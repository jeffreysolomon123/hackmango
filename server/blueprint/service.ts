// Blueprint planner: two structured agent steps over the selected problem.
//   1. strategy (angle, scope, judging plan, risks)
//   2. plan     (stack, architecture diagram, milestones + tasks for the coding agent)
// Files live in <project>/.hackmate/blueprint/. Each step's output is saved as
// soon as it validates, so a failed or cancelled plan step resumes from step 2.

import { readFileSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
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
import { hackmateDir } from '../storage/runs.ts'
import { renderBrief } from './brief.ts'

const PROMPTS = join(dirname(fileURLToPath(import.meta.url)), 'prompts')
const prompt = (name: 'strategy' | 'plan', vars: Record<string, string | number>) => {
  const read = (n: string) => readFileSync(join(PROMPTS, `${n}.md`), 'utf8').replace(/\r\n/g, '\n').trim()
  return `${read('preamble')}\n\n${fill(read(name), vars)}\n`
}

const WEB_TOOLS = ['WebSearch', 'WebFetch']
const MAX_ACTIVITY = 40

export const blueprintDir = (root: string) => join(hackmateDir(root), 'blueprint')
const files = (root: string) => ({
  state: join(blueprintDir(root), 'state.json'),
  strategy: join(blueprintDir(root), 'strategy.json'),
  plan: join(blueprintDir(root), 'plan.json'),
  brief: join(blueprintDir(root), 'BLUEPRINT.md'),
  raw: (step: BlueprintStepId) => join(blueprintDir(root), `${step}.raw.txt`),
  selected: join(hackmateDir(root), 'selected-problem.json'),
})

const now = () => new Date().toISOString()
const json = (v: unknown) => JSON.stringify(v, null, 2)

/** What the agent sees of the chosen problem: the substance, none of the pipeline bookkeeping. */
function promptVars(sel: SelectedProblem) {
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

function friendly(e: unknown): string {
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
  /** One planner per project folder. */
  private readonly active = new Map<string, { ctrl: AbortController; done: Promise<void> }>()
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
    return readJsonIfValid(files(root).selected, SelectedProblem)
  }

  /** The saved state, with a `running` blueprint that has no live process here shown as interrupted. */
  private async readState(root: string): Promise<BlueprintState | null> {
    const state = await readJsonIfValid(files(root).state, BlueprintState)
    if (state?.status === 'running' && !this.active.has(root)) {
      state.status = 'interrupted'
      state.message = 'The server stopped while the blueprint was being drafted. Continue to pick up where it left off.'
      state.ownerId = null
      for (const s of Object.values(state.steps)) if (s.status === 'running') s.status = 'pending'
      await writeJsonAtomic(files(root).state, state, BlueprintState)
    }
    return state
  }

  async get(root: string): Promise<BlueprintResponse> {
    const f = files(root)
    const [sel, state] = [await this.selected(root), await this.readState(root)]
    const stale = !!(sel && state && state.problemKey !== problemKeyOf(sel))
    if (!state || stale) return { state, stale, strategy: null, plan: null, briefPath: null }
    const strategy = await readJsonIfValid(f.strategy, BlueprintStrategy)
    const plan = await readJsonIfValid(f.plan, BlueprintPlan)
    return { state, stale, strategy, plan, briefPath: plan ? f.brief : null }
  }

  /**
   * Starts drafting in the background. `fresh` throws away saved steps; otherwise
   * a strategy already saved for this problem is reused and only the plan is drafted.
   */
  async start(root: string, opts: { fresh?: boolean } = {}): Promise<BlueprintState> {
    if (this.active.has(root)) throw new HttpError(409, 'conflict', 'The blueprint is already being drafted.')
    const sel = await this.selected(root)
    if (!sel) throw new HttpError(409, 'conflict', 'Choose a problem in the Finder first.')
    const f = files(root)
    const key = problemKeyOf(sel)
    const prev = await this.readState(root)

    let keepStrategy = false
    if (!opts.fresh && prev && prev.problemKey === key) keepStrategy = !!(await readJsonIfValid(f.strategy, BlueprintStrategy))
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
    }
    if (keepStrategy) state.steps.strategy = { ...state.steps.strategy, status: 'done' }
    await writeJsonAtomic(f.state, state, BlueprintState)

    const ctrl = new AbortController()
    const done = this.execute(root, sel, state, ctrl).finally(() => this.active.delete(root))
    this.active.set(root, { ctrl, done })
    return state
  }

  async cancel(root: string): Promise<BlueprintState | null> {
    const live = this.active.get(root)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    return this.readState(root)
  }

  private async execute(root: string, sel: SelectedProblem, state: BlueprintState, ctrl: AbortController) {
    const f = files(root)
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
