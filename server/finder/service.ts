// Run operations behind the Finder API (spec §7): start, the context gate,
// cancel, resume, twist and select. One RunController per active run.

import { copyFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  FinalistsOutput,
  HackathonContext,
  LensOutput,
  NoveltyOutput,
  RunMeta,
  SelectedProblem,
  UserProfile,
  type Twist,
} from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { EventLog } from '../storage/events.ts'
import { createRun, eventsFile, hackmateDir, readRun, stageFile, stagesDir, writeRun } from '../storage/runs.ts'
import { ensureStagesDir, RunController } from './pipeline.ts'
import type { Verifier } from './verify.ts'
import type { PageReader } from '../web/page-text.ts'

const RESUMABLE = new Set<RunMeta['status']>(['interrupted', 'cancelled', 'failed'])

export class FinderService {
  private readonly active = new Map<string, { ctl: RunController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly verify: Verifier
  private readonly ownerId: string
  private readonly readPages: PageReader

  constructor(deps: { runner: AgentRunner; config: ConfigStore; verify: Verifier; ownerId: string; readPages: PageReader }) {
    this.readPages = deps.readPages
    this.runner = deps.runner
    this.config = deps.config
    this.verify = deps.verify
    this.ownerId = deps.ownerId
  }

  isActive(runId: string) {
    return this.active.has(runId)
  }

  /** Resolves when the run's current execution settles (tests and shutdown). */
  async settled(runId: string) {
    await this.active.get(runId)?.done
  }

  /** Cancels every active run and waits for them to stop (server shutdown, tests). */
  async shutdown() {
    const all = [...this.active.values()]
    for (const { ctl } of all) {
      ctl.cancelRequested = true
      ctl.ctrl.abort()
    }
    await Promise.allSettled(all.map((a) => a.done))
  }

  private async load(root: string, runId: string) {
    const meta = await readRun(root, runId)
    if (!meta) throw new HttpError(404, 'not_found', 'Run not found.')
    return meta
  }

  /**
   * Starts (or continues) execution in the background. Waits for a previous
   * execution of the same run to finish winding down, and saves `running`
   * before returning so a client polling right after sees the new state.
   */
  private async launch(root: string, meta: RunMeta) {
    const previous = this.active.get(meta.id)
    if (previous) {
      if (!['waiting', 'interrupted', 'cancelled', 'failed'].includes(previous.ctl.meta.status))
        throw new HttpError(409, 'conflict', 'This run is already running.')
      await previous.done
    }
    if (this.active.has(meta.id)) throw new HttpError(409, 'conflict', 'This run is already running.')
    await ensureStagesDir(root, meta.id)
    meta.status = 'running'
    meta.message = null
    meta.reason = null
    await writeRun(root, meta)
    const log = await EventLog.open(meta.id, eventsFile(root, meta.id))
    const ctl = new RunController({ root, runner: this.runner, config: await this.config.read(), verify: this.verify, ownerId: this.ownerId, readPages: this.readPages }, meta, log)
    const done = ctl.execute().finally(() => this.active.delete(meta.id))
    this.active.set(meta.id, { ctl, done })
    return ctl.meta
  }

  async start(root: string, runId: string) {
    const meta = await this.load(root, runId)
    if (meta.status !== 'created') throw new HttpError(409, 'conflict', `This run is ${meta.status}; use resume instead.`)
    // The profile is project state (spec §3); the latest run's profile wins.
    await writeJsonAtomic(join(hackmateDir(root), 'profile.json'), meta.inputs.profile, UserProfile)
    return this.launch(root, meta)
  }

  /** The Stage 1 approval gate: the user's corrected context replaces the parsed one. */
  async confirmContext(root: string, runId: string, ctx: HackathonContext) {
    const meta = await this.load(root, runId)
    if (meta.status !== 'waiting') throw new HttpError(409, 'conflict', 'This run is not waiting for context approval.')
    await writeJsonAtomic(stageFile(root, runId, 'context'), ctx, HackathonContext)
    await writeJsonAtomic(join(hackmateDir(root), 'hackathon.json'), ctx, HackathonContext)
    meta.contextConfirmed = true
    await writeRun(root, meta)
    return this.launch(root, meta)
  }

  async cancel(root: string, runId: string) {
    const live = this.active.get(runId)
    if (live) {
      live.ctl.cancelRequested = true
      live.ctl.ctrl.abort()
      await live.done
      return (await this.load(root, runId))
    }
    const meta = await this.load(root, runId)
    if (meta.status === 'running' || meta.status === 'waiting' || meta.status === 'created') {
      // No live process (e.g. after a restart): just record the cancel.
      meta.status = 'cancelled'
      meta.ownerId = null
      meta.message = 'Cancelled.'
      await writeRun(root, meta)
      const log = await EventLog.open(runId, eventsFile(root, runId))
      await log.append({ type: 'run_cancelled' })
      return meta
    }
    throw new HttpError(409, 'conflict', `A ${meta.status} run cannot be cancelled.`)
  }

  /** Continues from the first unfinished stage; finished parts are skipped (spec §3). */
  async resume(root: string, runId: string) {
    const meta = await this.load(root, runId)
    if (meta.status === 'waiting') throw new HttpError(409, 'conflict', 'This run is waiting for you to confirm the hackathon details.')
    if (!RESUMABLE.has(meta.status)) throw new HttpError(409, 'conflict', `A ${meta.status} run cannot be resumed.`)
    for (const s of Object.values(meta.stages)) {
      if (s.status === 'running' || s.status === 'interrupted' || s.status === 'failed') {
        s.status = 'pending'
        s.error = null
      }
    }
    return this.launch(root, meta)
  }

  /**
   * A twist re-runs stages 4-8 as a new run linked to its parent, reusing the
   * parent's context, search space and evidence (spec §6, "Twists").
   */
  async twist(root: string, runId: string, twist: Twist) {
    const parent = await this.load(root, runId)
    if (parent.status !== 'done') throw new HttpError(409, 'conflict', 'Twists are available once a run has finished.')
    const { models } = await this.config.read()
    const child = await createRun(root, { mode: parent.mode, depth: parent.depth, inputs: parent.inputs, models: parent.models }, models, {
      parentRunId: parent.id,
      twist,
    })
    const from = stagesDir(root, parent.id)
    const to = stagesDir(root, child.id)
    await ensureStagesDir(root, child.id)
    for (const f of await readdir(from)) if (/^0[123]-.+\.json$/.test(f)) await copyFile(join(from, f), join(to, f))
    const at = new Date().toISOString()
    for (const s of ['context', 'searchspace', 'lenses'] as const)
      child.stages[s] = { status: 'done', startedAt: at, finishedAt: at, error: null, progress: null }
    child.contextConfirmed = true
    await writeRun(root, child)
    return this.launch(root, child)
  }

  /** Writes the handoff to Blueprint: .hackmate/selected-problem.json (spec §6). */
  async select(root: string, runId: string, candidateId: string): Promise<SelectedProblem> {
    const meta = await this.load(root, runId)
    if (meta.status !== 'done') throw new HttpError(409, 'conflict', 'Choose a problem once the run has finished.')
    const nov = await readJsonIfValid(stageFile(root, runId, 'novelty'), NoveltyOutput)
    const fin = await readJsonIfValid(stageFile(root, runId, 'finalize'), FinalistsOutput)
    const ctx = await readJsonIfValid(stageFile(root, runId, 'context'), HackathonContext)
    const candidate = nov?.candidates.find((c) => c.id === candidateId)
    if (!nov || !ctx || !candidate) throw new HttpError(404, 'not_found', 'That candidate is not part of this run.')

    const evidence = []
    for (const f of await readdir(stagesDir(root, runId))) {
      if (!/^03-lens-.+\.json$/.test(f)) continue
      const lens = await readJsonIfValid(join(stagesDir(root, runId), f), LensOutput)
      for (const item of lens?.items ?? []) if (candidate.evidenceIds.includes(item.id)) evidence.push(item)
    }
    const selected: SelectedProblem = {
      selectedAt: new Date().toISOString(),
      runId,
      candidate,
      finalist: fin?.finalists.find((f) => f.candidateId === candidateId) ?? null,
      evidence,
      novelty: nov.checks.find((c) => c.candidateId === candidateId) ?? null,
      hackathon: ctx,
      profile: meta.inputs.profile,
    }
    await writeJsonAtomic(join(hackmateDir(root), 'selected-problem.json'), selected, SelectedProblem)
    return selected
  }
}
