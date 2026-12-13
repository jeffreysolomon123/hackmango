// Blueprint planner: two structured agent steps over the selected problem.
//   1. strategy (angle, scope, judging plan, risks)
//   2. plan     (stack, architecture diagram, milestones + tasks for the coding agent)
// Each chosen problem keeps its own blueprint, so switching problems in the Finder
// and back never loses one:
//   <project>/.hackmango/blueprint/problems/<runId>_<candidateId>/
// Each step's output is saved as soon as it validates, so a failed or cancelled
// plan step resumes from step 2.

import { readFileSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ZodType } from 'zod'
import {
  BlueprintPlan,
  BlueprintState,
  BlueprintStrategy,
  problemKeyOf,
  type BlueprintResponse,
  type BlueprintStepId,
} from '../../shared/blueprint/schemas.ts'
import { SelectedProblem } from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredCallError, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import type { ConfigStore } from '../config.ts'
import { fill } from '../finder/prompts.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeFileAtomic, writeJsonAtomic } from '../storage/atomic.ts'
import { hackmangoDir } from '../storage/runs.ts'
import { renderBrief } from './brief.ts'

const PROMPTS = join(dirname(fileURLToPath(import.meta.url)), 'prompts')
export const prompt = (name: 'strategy' | 'plan' | 'chat', vars: Record<string, string | number>) => {
  const read = (n: string) => readFileSync(join(PROMPTS, `${n}.md`), 'utf8').replace(/\r\n/g, '\n').trim()
  return `${read('preamble')}\n\n${fill(read(name), vars)}\n`
}

const WEB_TOOLS = ['WebSearch', 'WebFetch']
const MAX_ACTIVITY = 40

export const blueprintDir = (root: string) => join(hackmangoDir(root), 'blueprint')
export const selectedFile = (root: string) => join(hackmangoDir(root), 'selected-problem.json')

/** Which blueprint a selection uses: stable across re-choosing the same problem (unlike problemKey, which has the time). */
export const blueprintSlot = (sel: { runId: string; candidate: { id: string } }) =>
  `${sel.runId}_${sel.candidate.id}`.replace(/[^A-Za-z0-9-]/g, '_')

const filesIn = (dir: string) => ({
  dir,
  state: join(dir, 'state.json'),
  strategy: join(dir, 'strategy.json'),
  plan: join(dir, 'plan.json'),
  brief: join(dir, 'BLUEPRINT.md'),
  raw: (step: BlueprintStepId) => join(dir, `${step}.raw.txt`),
})
const files = (root: string, slot: string) => filesIn(join(blueprintDir(root), 'problems', slot))
/** The folder holding one problem's blueprint (and its chat). */
export const slotDir = (root: string, slot: string) => files(root, slot).dir
/** Before per-problem folders, the one blueprint lived directly in .hackmango/blueprint/. */
const legacyFiles = (root: string) => filesIn(blueprintDir(root))

const now = () => new Date().toISOString()
const json = (v: unknown) => JSON.stringify(v, null, 2)

/** What the agent sees of the chosen problem: the substance, none of the pipeline bookkeeping. */
export function promptVars(sel: SelectedProblem) {
  const c = sel.candidate
  const f = sel.finalist
  const problem = {
    title: c.title,
    oneLiner: f?.oneLiner ?? null,
    summary: f?.summary ?? null,
    statement: c.statement,
    who: c.who,
    currentWorkaround: c.currentWorkaround,
    whyUnsolved: c.whyUnsolved,
    angle: c.angleNote,
    defaultApproachMostTeamsTake: c.defaultApproach,
    demoGoldenPath: f?.demoGoldenPath ?? null,
    feasibility: f?.feasibility ?? null,
    knownRisks: f?.risks ?? [],
    hackathonFit: f?.hackathonFit ?? [],
  }
  const evidence = sel.evidence.map((e) => ({ id: e.id, title: e.title, url: e.url, quote: e.quote, summary: e.summary, workaround: e.workaround }))
  const novelty = sel.novelty
    ? { crowdedness: sel.novelty.crowdedness, gapNote: sel.novelty.gapNote, similar: sel.novelty.similar.map((s) => ({ name: s.name, url: s.url, whatTheyDoDifferently: s.whatTheyDoDifferently })) }
    : null
  const h = sel.hackathon
  const hackathon = {
    name: h.name,
    theme: h.theme,
    deadline: h.deadline,
    judgingCriteria: h.judgingCriteria,
    sponsors: h.sponsors,
    submissionRequirements: h.submissionRequirements,
    teamLimits: h.teamLimits,
  }
  return {
    problem: json(problem),
    evidence: json(evidence),
    novelty: json(novelty),
    hackathon: json(hackathon),
    hoursAvailable: sel.profile.hoursAvailable,
    teamSize: sel.profile.teamSize,
    skills: sel.profile.skills.join(', ') || 'not given',
  }
}

export function friendly(e: unknown): string {
  if (e instanceof StructuredOutputError) return 'The agent’s answer did not match the plan format, even after a repair attempt. Try again.'
  if (e instanceof AgentCallError) {
    if (e.kind === 'quota') return 'Your agent hit its usage limit. Wait for it to reset, then continue.'
    if (e.kind === 'auth') return 'Your agent is not logged in. Log in (claude /login), then continue.'
    if (e.kind === 'not_installed') return 'No coding agent was found. Install Claude Code, then continue.'
    if (e.kind === 'timeout') return 'The agent took too long to answer, twice. Try again.'
    if (e.kind === 'cancelled') return 'Stopped.'
  }
  return e instanceof Error ? e.message : 'Something went wrong.'
}

export class BlueprintService {
  /** One planner per project folder, drafting the blueprint in `slot`. */
  private readonly active = new Map<string, { slot: string; ctrl: AbortController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly ownerId: string

  constructor(deps: { runner: AgentRunner; config: ConfigStore; ownerId: string }) {
    this.runner = deps.runner
    this.config = deps.config
    this.ownerId = deps.ownerId
  }

  async settled(root: string) {
    await this.active.get(root)?.done
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  private async selected(root: string) {
    return readJsonIfValid(selectedFile(root), SelectedProblem)
  }

  /**
   * Moves a blueprint saved before per-problem folders into its problem's folder.
   * Old files only record selectedAt + candidate id (no run id), so they move when
   * the candidate id matches and the selected run already existed at that time.
   */
  private async migrateLegacy(root: string, sel: SelectedProblem) {
    const old = legacyFiles(root)
    const state = await readJsonIfValid(old.state, BlueprintState)
    if (!state) return
    const hash = state.problemKey.lastIndexOf('#')
    const [oldAt, oldId] = [state.problemKey.slice(0, hash), state.problemKey.slice(hash + 1)]
    // Run ids start with their creation time: 20261127-183205-…
    const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(sel.runId)
    const runAt = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN
    if (oldId !== sel.candidate.id || !(runAt <= Date.parse(oldAt))) return
    const f = files(root, blueprintSlot(sel))
    if (await readJsonIfValid(f.state, BlueprintState)) return
    await mkdir(f.dir, { recursive: true })
    for (const k of ['strategy', 'plan', 'brief', 'state'] as const) await rename(old[k], f[k]).catch(() => {})
    for (const id of ['strategy', 'plan'] as const) await rename(old.raw(id), f.raw(id)).catch(() => {})
  }

  /** The saved state, with a `running` blueprint that has no live process here shown as interrupted. */
  private async readState(root: string, slot: string): Promise<BlueprintState | null> {
    const f = files(root, slot)
    const state = await readJsonIfValid(f.state, BlueprintState)
    if (state?.status === 'running' && this.active.get(root)?.slot !== slot) {
      state.status = 'interrupted'
      state.message = 'The server stopped while the blueprint was being drafted. Continue to pick up where it left off.'
      state.ownerId = null
      for (const s of Object.values(state.steps)) if (s.status === 'running') s.status = 'pending'
      await writeJsonAtomic(f.state, state, BlueprintState)
    }
    return state
  }

  /** The blueprint of the problem chosen now. `stale` is always false: every problem has its own. */
  async get(root: string): Promise<BlueprintResponse> {
    const sel = await this.selected(root)
    if (!sel) return { state: null, stale: false, strategy: null, plan: null, briefPath: null }
    await this.migrateLegacy(root, sel)
    const slot = blueprintSlot(sel)
    const f = files(root, slot)
    const state = await this.readState(root, slot)
    if (!state) return { state: null, stale: false, strategy: null, plan: null, briefPath: null }
    const strategy = await readJsonIfValid(f.strategy, BlueprintStrategy)
    const plan = await readJsonIfValid(f.plan, BlueprintPlan)
    return { state, stale: false, strategy, plan, briefPath: plan ? f.brief : null }
  }

  /**
   * Starts drafting in the background. `fresh` throws away saved steps; otherwise
   * a strategy already saved for this problem is reused and only the plan is drafted.
   */
  async start(root: string, opts: { fresh?: boolean } = {}): Promise<BlueprintState> {
    const sel = await this.selected(root)
    if (!sel) throw new HttpError(409, 'conflict', 'Choose a problem in the Finder first.')
    const slot = blueprintSlot(sel)
    const live = this.active.get(root)
    if (live)
      throw new HttpError(
        409,
        'conflict',
        live.slot === slot
          ? 'The blueprint is already being drafted.'
          : 'A blueprint for another problem is still being drafted. Wait for it to finish, or choose that problem again to stop it.',
      )
    await this.migrateLegacy(root, sel)
    const f = files(root, slot)
    await mkdir(f.dir, { recursive: true })
    const key = problemKeyOf(sel)
    const prev = await this.readState(root, slot)

    // Same problem (re-choosing it gives a new problemKey, so match on the folder): reuse its strategy.
    let keepStrategy = false
    if (!opts.fresh && prev) keepStrategy = !!(await readJsonIfValid(f.strategy, BlueprintStrategy))
    if (!keepStrategy) await rm(f.strategy, { force: true })
    await rm(f.plan, { force: true })
    await rm(f.brief, { force: true })

    const at = now()
    const state: BlueprintState = {
      problemKey: key,
      status: 'running',
      steps: {
        strategy: keepStrategy && prev ? prev.steps.strategy : { status: 'pending', startedAt: null, finishedAt: null },
        plan: { status: 'pending', startedAt: null, finishedAt: null },
      },
      startedAt: keepStrategy && prev?.startedAt ? prev.startedAt : at,
      finishedAt: null,
      agentCalls: keepStrategy && prev ? prev.agentCalls : 0,
      message: null,
      ownerId: this.ownerId,
      activity: keepStrategy && prev ? prev.activity : [],
      // A redraft is a new version too: suggestions made against the old one must not apply to it.
      revision: (prev?.revision ?? 0) + 1,
      editedAt: null,
    }
    if (keepStrategy) state.steps.strategy = { ...state.steps.strategy, status: 'done' }
    await writeJsonAtomic(f.state, state, BlueprintState)

    const ctrl = new AbortController()
    const done = this.execute(root, sel, state, ctrl).finally(() => this.active.delete(root))
    this.active.set(root, { slot, ctrl, done })
    return state
  }

  /**
   * Replaces the finished blueprint's strategy and/or plan (an edit from the chat, or an undo)
   * and re-renders BLUEPRINT.md. Refused when the blueprint moved on since `baseRevision`.
   * Returns what it replaced, so the caller can undo, and the new revision.
   */
  async applyEdit(
    root: string,
    edit: { strategy: BlueprintStrategy | null; plan: BlueprintPlan | null; baseRevision: number },
  ): Promise<{ revision: number; before: { strategy: BlueprintStrategy; plan: BlueprintPlan } }> {
    const sel = await this.selected(root)
    if (!sel) throw new HttpError(409, 'conflict', 'Choose a problem in the Finder first.')
    const slot = blueprintSlot(sel)
    if (this.active.get(root)?.slot === slot) throw new HttpError(409, 'conflict', 'The blueprint is being drafted. Wait for it to finish.')
    const f = files(root, slot)
    const state = await this.readState(root, slot)
    const strategy = await readJsonIfValid(f.strategy, BlueprintStrategy)
    const plan = await readJsonIfValid(f.plan, BlueprintPlan)
    if (state?.status !== 'done' || !strategy || !plan) throw new HttpError(409, 'conflict', 'Finish the blueprint before changing it.')
    if (state.revision !== edit.baseRevision)
      throw new HttpError(409, 'conflict', 'The blueprint has changed since this was suggested. Ask again for a version based on the current blueprint.')
    const next = { strategy: edit.strategy ?? strategy, plan: edit.plan ?? plan }
    await writeJsonAtomic(f.strategy, next.strategy, BlueprintStrategy)
    await writeJsonAtomic(f.plan, next.plan, BlueprintPlan)
    await writeFileAtomic(f.brief, renderBrief(sel, next.strategy, next.plan))
    state.revision += 1
    state.editedAt = now()
    await writeJsonAtomic(f.state, state, BlueprintState)
    return { revision: state.revision, before: { strategy, plan } }
  }

  async cancel(root: string): Promise<BlueprintState | null> {
    const live = this.active.get(root)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    const sel = await this.selected(root)
    return sel ? this.readState(root, blueprintSlot(sel)) : null
  }

  private async execute(root: string, sel: SelectedProblem, state: BlueprintState, ctrl: AbortController) {
    const f = files(root, blueprintSlot(sel))
    const config = await this.config.read()
    const vars = promptVars(sel)
    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => writeJsonAtomic(f.state, snap, BlueprintState)).catch(() => {})
      return saving
    }

    const step = async <T>(id: BlueprintStepId, text: string, schema: ZodType<T>, timeoutMs: number): Promise<T> => {
      state.steps[id] = { status: 'running', startedAt: now(), finishedAt: null }
      await save()
      try {
        const r = await runStructured({
          runner: this.runner,
          schema,
          prompt: text,
          tag: `blueprint:${id}`,
          cwd: root,
          model: config.models.strong,
          allowedTools: WEB_TOOLS,
          timeoutMs,
          signal: ctrl.signal,
          onEvent: (e) => {
            if (e.type !== 'tool_use') return
            state.activity = [...state.activity, { at: now(), step: id, tool: e.tool, summary: e.summary.slice(0, 200) }].slice(-MAX_ACTIVITY)
            void save()
          },
        })
        state.agentCalls += r.record.processes
        state.steps[id] = { ...state.steps[id], status: 'done', finishedAt: now() }
        await save()
        return r.data
      } catch (e) {
        if (e instanceof StructuredCallError || e instanceof StructuredOutputError) state.agentCalls += e.record.processes
        if (e instanceof StructuredOutputError) await writeFile(f.raw(id), e.raw, 'utf8').catch(() => {})
        state.steps[id] = { ...state.steps[id], status: 'failed', finishedAt: now() }
        throw e
      }
    }

    try {
      let strategy = state.steps.strategy.status === 'done' ? await readJsonIfValid(f.strategy, BlueprintStrategy) : null
      if (!strategy) {
        strategy = await step('strategy', prompt('strategy', vars), BlueprintStrategy, config.agentTimeoutMs)
        await writeJsonAtomic(f.strategy, strategy, BlueprintStrategy)
      }
      const plan = await step('plan', prompt('plan', { ...vars, strategy: json(strategy) }), BlueprintPlan, Math.round(config.agentTimeoutMs * 1.5))
      await writeJsonAtomic(f.plan, plan, BlueprintPlan)
      await writeFileAtomic(f.brief, renderBrief(sel, strategy, plan))
      state.status = 'done'
      state.message = null
    } catch (e) {
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      const paused = e instanceof AgentCallError && (e.kind === 'quota' || e.kind === 'auth')
      state.status = cancelled ? 'cancelled' : paused ? 'interrupted' : 'failed'
      state.message = cancelled ? 'Stopped. Continue to pick up where it left off.' : friendly(e)
      for (const s of Object.values(state.steps)) if (s.status === 'running') s.status = cancelled ? 'pending' : 'failed'
    }
    state.finishedAt = now()
    state.ownerId = null
    await save()
  }
}
