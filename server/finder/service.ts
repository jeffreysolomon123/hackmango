// Run operations behind the Finder API (spec §7): start, the context gate,
// cancel, resume and select. One RunController per active run.

import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  FinalistsOutput,
  HackathonContext,
  LensOutput,
  NoveltyOutput,
  RunMeta,
  SelectedProblem,
  UserProfile,
} from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { EventLog } from '../storage/events.ts'
import { eventsFile, hackmangoDir, readRun, stageFile, stagesDir, writeRun } from '../storage/runs.ts'
import { findProposal } from './chat.ts'
import { ensureStagesDir, RunController } from './pipeline.ts'
import type { Verifier } from './verify.ts'
import type { PageReader } from '../web/page-text.ts'

const RESUMABLE = new Set<RunMeta['status']>(['interrupted', 'cancelled', 'failed'])

async function hasEvidence(root: string, runId: string) {
  const dir = stagesDir(root, runId)
  for (const f of await readdir(dir).catch(() => [] as string[]))
    if (/^03-lens-.+\.json$/.test(f) && (await readJsonIfValid(join(dir, f), LensOutput))?.items.length) return true
  return false
}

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
    await writeJsonAtomic(join(hackmangoDir(root), 'profile.json'), meta.inputs.profile, UserProfile)
    return this.launch(root, meta)
  }

  /** The Stage 1 approval gate: the user's corrected context replaces the parsed one. */
  async confirmContext(root: string, runId: string, ctx: HackathonContext) {
    const meta = await this.load(root, runId)
    if (meta.status !== 'waiting') throw new HttpError(409, 'conflict', 'This run is not waiting for context approval.')
    await writeJsonAtomic(stageFile(root, runId, 'context'), ctx, HackathonContext)
    await writeJsonAtomic(join(hackmangoDir(root), 'hackathon.json'), ctx, HackathonContext)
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

  /**
   * Results from what was found so far: stops the research and goes straight to the
   * write-up. Works on a running run and on one that was cancelled or interrupted.
   */
  async finish(root: string, runId: string) {
    const meta = await this.load(root, runId)
    const live = this.active.get(runId)
    const running = live?.ctl.meta.status === 'running'
    if (!running && !RESUMABLE.has(meta.status)) throw new HttpError(409, 'conflict', `A ${meta.status} run cannot be finished early.`)
    if (!(await hasEvidence(root, runId))) throw new HttpError(409, 'conflict', 'Nothing has been found yet, so there are no results to show.')
    if (running) {
      if (!live.ctl.finishing) await live.ctl.finishEarly()
      return live.ctl.meta
    }
    meta.finishEarly = true
    return this.relaunch(root, meta)
  }

  /** Continues from the first unfinished stage; finished parts are skipped (spec §3). */
  async resume(root: string, runId: string) {
    const meta = await this.load(root, runId)
    if (meta.status === 'waiting') throw new HttpError(409, 'conflict', 'This run is waiting for you to confirm the hackathon details.')
    if (!RESUMABLE.has(meta.status)) throw new HttpError(409, 'conflict', `A ${meta.status} run cannot be resumed.`)
    return this.relaunch(root, meta)
  }

  private relaunch(root: string, meta: RunMeta) {
    for (const s of Object.values(meta.stages)) {
      if (s.status === 'running' || s.status === 'interrupted' || s.status === 'failed') {
        s.status = 'pending'
        s.error = null
      }
    }
    return this.launch(root, meta)
  }

  /** Writes the handoff to Blueprint: .hackmango/selected-problem.json (spec §6). */
  async select(root: string, runId: string, candidateId: string, proposalId?: string): Promise<SelectedProblem> {
    const meta = await this.load(root, runId)
    if (meta.status !== 'done') throw new HttpError(409, 'conflict', 'Choose a problem once the run has finished.')
    const nov = await readJsonIfValid(stageFile(root, runId, 'novelty'), NoveltyOutput)
    const fin = await readJsonIfValid(stageFile(root, runId, 'finalize'), FinalistsOutput)
    const ctx = await readJsonIfValid(stageFile(root, runId, 'context'), HackathonContext)
    const base = nov?.candidates.find((c) => c.id === candidateId)
    if (!nov || !ctx || !base) throw new HttpError(404, 'not_found', 'That candidate is not part of this run.')
    const baseFinalist = fin?.finalists.find((f) => f.candidateId === candidateId) ?? null
    const baseNovelty = nov.checks.find((c) => c.candidateId === candidateId) ?? null

    // A chat proposal is chosen as its own candidate (its own id), built on the base's evidence.
    const proposal = proposalId ? await findProposal(root, runId, proposalId) : null
    if (proposalId && (!proposal || proposal.baseCandidateId !== candidateId))
      throw new HttpError(404, 'not_found', 'That suggestion is not part of this chat.')
    const candidate = proposal
      ? { ...base, id: proposal.id, title: proposal.title, statement: proposal.statement, who: proposal.who, currentWorkaround: proposal.currentWorkaround, angleNote: proposal.angleNote }
      : base

    const evidence = []
    for (const f of await readdir(stagesDir(root, runId))) {
      if (!/^03-lens-.+\.json$/.test(f)) continue
      const lens = await readJsonIfValid(join(stagesDir(root, runId), f), LensOutput)
      for (const item of lens?.items ?? []) if (base.evidenceIds.includes(item.id)) evidence.push(item)
    }
    const selected: SelectedProblem = {
      selectedAt: new Date().toISOString(),
      runId,
      candidate,
      finalist:
        proposal && baseFinalist
          ? { ...baseFinalist, candidateId: proposal.id, oneLiner: proposal.oneLiner, summary: proposal.summary, who: proposal.who, today: proposal.currentWorkaround, demoGoldenPath: proposal.demoGoldenPath }
          : baseFinalist,
      evidence,
      novelty: proposal && baseNovelty ? { ...baseNovelty, candidateId: proposal.id } : baseNovelty,
      hackathon: ctx,
      profile: meta.inputs.profile,
    }
    await writeJsonAtomic(join(hackmangoDir(root), 'selected-problem.json'), selected, SelectedProblem)
    return selected
  }
}
