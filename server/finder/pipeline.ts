// The Problem Finder pipeline (spec §6). One RunController per active run.
// Every stage reads its inputs from the previous stages' files and writes its
// own, so any run can be resumed from disk after a cancel, crash or restart.

import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ZodType } from 'zod'
import { DEPTH_PRESETS, JUDGE_PERSONAS } from '../../shared/finder/plan.ts'
import {
  CandidatesOutput,
  DedupedOutput,
  FinalistsOutput,
  HackathonContext,
  JudgeOutput,
  LensOutput,
  NoveltyCheck,
  NoveltyOutput,
  SearchSpaceOutput,
  STAGE_IDS,
  TournamentOutput,
  type EvidenceItem,
  type FinderEventInput,
  type Judgment,
  type LensName,
  type ModelTier,
  type ProblemCandidate,
  type RunMeta,
  type StageId,
  type StageStatus,
  type Twist,
} from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredCallError, StructuredOutputError, type StructuredCallRecord } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import type { AppConfig } from '../config.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import type { EventLog } from '../storage/events.ts'
import { hackmangoDir, readRun, stageFile, stagesDir, writeRun } from '../storage/runs.ts'
import { applyVerdicts, minimalContext, normalizeEvidence, parseStatementList, sanitizeCandidates, seedScore } from './candidates.ts'
import { clusterOf, pickDiverse } from './diversity.ts'
import { evidenceSchema, renderPrompt } from './prompts.ts'
import { applyResult, combineOrders, ELO_START, isCited, swissPairs, type Pair, type PairResult } from './tournament.ts'
import type { Verifier } from './verify.ts'
import { contextSource } from '../web/context-source.ts'
import type { PageReader } from '../web/page-text.ts'

export type PipelineDeps = {
  root: string
  runner: AgentRunner
  config: AppConfig
  verify: Verifier
  ownerId: string
  /** Reads the hackathon page as text for the context stage. */
  readPages: PageReader
}

/** A deliberate stop with a user-facing reason (not a crash). */
export class FinderStop extends Error {
  readonly reason: 'zero_results' | 'weak_evidence'
  constructor(reason: 'zero_results' | 'weak_evidence', message: string) {
    super(message)
    this.reason = reason
  }
}

const WEB = ['WebSearch', 'WebFetch']
const FATAL = new Set(['quota', 'auth', 'not_installed', 'cancelled'])
const isFatal = (e: unknown) => e instanceof AgentCallError && FATAL.has(e.kind)

export const GENERATORS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const
export const PERSONAS: Record<string, string> = {
  A: 'the person who lives this problem every week',
  B: 'a builder who sees what became possible in the last 12 months',
  C: 'someone who asks how an unrelated field already solved this (cross-domain analogy)',
  D: 'a contrarian who rejects what most teams will build',
  E: 'the skeptical user who would actually pay to make this go away',
  F: 'a frontline worker who runs the current workaround every day',
  G: 'an investor looking for the narrowest wedge with recurring pain',
  H: 'a designer who wants the smallest demo that changes someone’s day',
}

const TWIST_NOTE: Record<Twist, string> = {
  local: 'Twist: make every candidate more local: a specific place, community or neighbourhood the team can actually reach.',
  technical: 'Twist: make every candidate more technical: problems whose solution needs a non-trivial technical core.',
  social: 'Twist: push towards more social impact: who is worst off, and what would change for them.',
  riskier: 'Twist: take more risk: less obvious problems with a bigger payoff if the demo lands.',
}

const now = () => new Date().toISOString()
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export class RunController {
  meta: RunMeta
  readonly log: EventLog
  readonly deps: PipelineDeps
  readonly ctrl = new AbortController()
  cancelRequested = false
  private fatal: Error | null = null
  private currentStage: StageId | null = null
  private saving: Promise<unknown> = Promise.resolve()

  constructor(deps: PipelineDeps, meta: RunMeta, log: EventLog) {
    this.deps = deps
    this.meta = meta
    this.log = log
  }

  get root() {
    return this.deps.root
  }
  get id() {
    return this.meta.id
  }
  get preset() {
    return DEPTH_PRESETS[this.meta.depth]
  }
  path(stage: StageId, part?: string) {
    return stageFile(this.root, this.id, stage, part)
  }
  partPath(name: string) {
    return join(stagesDir(this.root, this.id), name)
  }

  /* ---------------------------------------------------------------- bookkeeping */

  save() {
    const snapshot = structuredClone(this.meta)
    const job = this.saving.then(() => writeRun(this.root, snapshot))
    this.saving = job.catch(() => {})
    return job
  }

  emit(e: FinderEventInput) {
    return this.log.append(e)
  }

  private async setStage(stage: StageId, status: StageStatus, error: string | null = null) {
    const s = this.meta.stages[stage]
    s.status = status
    s.error = error
    if (status === 'running') {
      s.startedAt = now()
      s.finishedAt = null
      s.progress = null
    } else if (status !== 'pending') s.finishedAt = now()
    await this.save()
  }

  async progress(stage: StageId, done: number, total: number, label: string) {
    this.meta.stages[stage].progress = { done, total }
    await this.save()
    await this.emit({ type: 'stage_progress', stage, done, total, label })
  }

  private async logCall(stage: StageId, record: StructuredCallRecord) {
    this.meta.agentCalls += record.processes
    await this.save()
    await this.emit({ type: 'agent_call', stage, ...record, outcome: record.outcome === 'other' ? 'failed' : record.outcome })
  }

  /** Records the first run-stopping error and kills every sibling call of this run. */
  private trip(e: Error) {
    if (!this.fatal) this.fatal = e
    this.ctrl.abort()
  }

  /** One agent step with schema validation, repair and retry (spec §5). */
  async agent<T>(stage: StageId, tag: string, tier: ModelTier, prompt: string, schema: ZodType<T>, tools: string[]): Promise<T> {
    try {
      const r = await runStructured({
        runner: this.deps.runner,
        schema,
        prompt,
        tag,
        cwd: this.root,
        model: this.meta.models[tier],
        allowedTools: tools,
        timeoutMs: this.deps.config.agentTimeoutMs,
        signal: this.ctrl.signal,
        onEvent: (e) => {
          if (e.type === 'tool_use') void this.emit({ type: 'agent_event', stage, tool: e.tool, summary: e.summary })
        },
      })
      await this.logCall(stage, r.record)
      return r.data
    } catch (e) {
      if (e instanceof StructuredCallError || e instanceof StructuredOutputError) await this.logCall(stage, e.record)
      if (e instanceof StructuredOutputError) await writeFile(this.partPath(`${slug(tag)}.raw.txt`), e.raw, 'utf8').catch(() => {})
      if (isFatal(e)) this.trip(e as Error)
      throw e
    }
  }

  /**
   * Runs independent parts of a stage in parallel (the runner caps processes).
   * A part that fails for its own reasons is logged and skipped; quota, auth and
   * cancel stop the whole run.
   */
  async parts<T>(stage: StageId, items: T[], label: (t: T) => string, fn: (t: T) => Promise<void>) {
    let done = 0
    await this.progress(stage, 0, items.length, 'starting')
    await Promise.allSettled(
      items.map(async (t) => {
        try {
          await fn(t)
        } catch (e) {
          if (isFatal(e) || this.ctrl.signal.aborted) {
            if (isFatal(e)) this.trip(e as Error)
            return
          }
          await this.emit({ type: 'error', stage, message: `${label(t)}: ${(e as Error).message}`, recoverable: true })
        }
        await this.progress(stage, ++done, items.length, label(t))
      }),
    )
    if (this.fatal) throw this.fatal
    if (this.cancelRequested) throw new AgentCallError('cancelled', 'Cancelled.')
  }

  /* ---------------------------------------------------------------- loading stage outputs */

  context = async () => {
    const c = await readJsonIfValid(this.path('context'), HackathonContext)
    if (!c) throw new Error('The hackathon context is missing; run the context stage again.')
    return c
  }
  searchSpace = async () => {
    const s = await readJsonIfValid(this.path('searchspace'), SearchSpaceOutput)
    if (!s) throw new Error('The search space is missing.')
    return s
  }
  private async filesMatching(re: RegExp) {
    try {
      return (await readdir(stagesDir(this.root, this.id))).filter((f) => re.test(f)).sort()
    } catch {
      return []
    }
  }
  lensOutputs = async () => {
    const outs: LensOutput[] = []
    for (const f of await this.filesMatching(/^03-lens-.+\.json$/)) {
      const o = await readJsonIfValid(this.partPath(f), LensOutput)
      if (o) outs.push(o)
    }
    return outs
  }
  evidencePool = async () => new Map((await this.lensOutputs()).flatMap((o) => o.items).map((i) => [i.id, i] as const))
  allCandidates = async () => {
    const all: ProblemCandidate[] = []
    for (const f of await this.filesMatching(/^04-candidates-.+\.json$/)) {
      const o = await readJsonIfValid(this.partPath(f), CandidatesOutput)
      if (o) all.push(...o.candidates)
    }
    return all
  }

  /** A stage marked done is only trusted if its output file still validates. */
  private async outputValid(stage: StageId) {
    switch (stage) {
      case 'context':
        return !!(await readJsonIfValid(this.path('context'), HackathonContext))
      case 'searchspace':
        return !!(await readJsonIfValid(this.path('searchspace'), SearchSpaceOutput))
      case 'lenses':
        return (await this.lensOutputs()).length > 0
      case 'generate':
        return (await this.filesMatching(/^04-candidates-.+\.json$/)).length > 0
      case 'dedupe':
        return !!(await readJsonIfValid(this.path('dedupe'), DedupedOutput))
      case 'novelty':
        return !!(await readJsonIfValid(this.path('novelty'), NoveltyOutput))
      case 'tournament':
        return this.meta.stages.tournament.status === 'skipped' || !!(await readJsonIfValid(this.path('tournament'), TournamentOutput))
      case 'finalize':
        return !!(await readJsonIfValid(this.path('finalize'), FinalistsOutput))
    }
  }

  /* ---------------------------------------------------------------- the run */

  async execute() {
    this.meta.status = 'running'
    this.meta.ownerId = this.deps.ownerId
    this.meta.message = null
    this.meta.reason = null
    await this.save()
    await this.emit({ type: 'run_started' })
    try {
      for (const stage of STAGE_IDS) {
        const st = this.meta.stages[stage].status
        if ((st === 'done' || st === 'skipped') && (await this.outputValid(stage))) continue
        if (stage !== 'context' && !this.meta.contextConfirmed) return this.waitAtGate()
        this.currentStage = stage
        await this.setStage(stage, 'running')
        await this.emit({ type: 'stage_started', stage })
        const status = (await STAGES[stage](this)) ?? 'done'
        await this.setStage(stage, status)
        await this.emit({ type: 'stage_done', stage, status })
        this.currentStage = null
        if (stage === 'context' && !this.meta.contextConfirmed) return this.waitAtGate()
      }
      this.meta.status = 'done'
      this.meta.ownerId = null
      await this.save()
      await this.emit({ type: 'run_done' })
    } catch (e) {
      await this.handleFailure(e)
    }
  }

  private async waitAtGate() {
    this.meta.status = 'waiting'
    this.meta.ownerId = null
    await this.save()
    await this.emit({ type: 'gate_waiting', gate: 'context' })
  }

  private async handleFailure(e: unknown) {
    const stage = this.currentStage
    const err = (this.fatal ?? e) as Error
    const kind = err instanceof AgentCallError ? err.kind : null
    this.meta.ownerId = null

    if (this.cancelRequested || kind === 'cancelled') {
      if (stage) await this.setStage(stage, 'interrupted', 'Cancelled')
      this.meta.status = 'cancelled'
      this.meta.message = 'Cancelled. Resume continues from where it stopped.'
      await this.save()
      await this.emit({ type: 'run_cancelled' })
      return
    }
    if (kind === 'quota' || kind === 'auth' || kind === 'not_installed') {
      const human = {
        quota: `Your agent hit its usage limit (${err.message}). Wait for it to reset, then Resume.`,
        auth: 'Claude Code is not logged in. Run `claude` in a terminal, log in, then Resume.',
        not_installed: 'Claude Code could not be started. Check it is installed and on your PATH, then Resume.',
      }[kind]
      if (stage) await this.setStage(stage, 'interrupted', err.message)
      this.meta.status = 'interrupted'
      this.meta.reason = kind
      this.meta.message = human
      await this.save()
      await this.emit({ type: 'error', stage, message: human, recoverable: true })
      await this.emit({ type: 'run_interrupted', reason: human })
      return
    }
    if (err instanceof FinderStop) {
      if (stage) await this.setStage(stage, 'failed', err.message)
      this.meta.status = 'failed'
      this.meta.reason = err.reason
      this.meta.message = err.message
      await this.save()
      await this.emit({ type: 'error', stage, message: err.message, recoverable: false })
      await this.emit({ type: 'run_failed', message: err.message })
      return
    }
    const message =
      err instanceof StructuredOutputError
        ? `${err.message} The raw output was saved next to the stage files.`
        : `${stage ? `The ${stage} stage failed: ` : ''}${err.message}`
    if (stage) await this.setStage(stage, 'failed', message)
    this.meta.status = 'failed'
    this.meta.reason = 'stage_failed'
    this.meta.message = message
    await this.save()
    await this.emit({ type: 'error', stage, message, recoverable: true })
    await this.emit({ type: 'run_failed', message })
  }
}

/* ==================================================================== stages */

type Stage = (c: RunController) => Promise<StageStatus | void>

const criteriaText = (ctx: HackathonContext) =>
  ctx.judgingCriteria.length
    ? ctx.judgingCriteria.map((c) => `${c.name}${c.weight != null ? ` (${c.weight}%)` : ''}`).join('; ')
    : 'not published'

const compactEvidence = (e: EvidenceItem) => ({
  id: e.id,
  lens: e.lens,
  title: e.title,
  quote: e.quote,
  who: e.who,
  situation: e.situation,
  workaround: e.workaround,
  summary: e.summary,
  verified: e.verified,
})

/* ---------------------------------------------------------------- 1. context */

const sameUrl = (a: string, b: string) => {
  const norm = (u: string) =>
    u.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[#?].*$/, '').replace(/\/+$/, '')
  return norm(a) === norm(b)
}

const contextStage: Stage = async (c) => {
  const { inputs, mode } = c.meta
  const hasSource = !!(inputs.hackathonUrl || inputs.hackathonText?.trim())
  // Details the user already confirmed (on the Intake page or an earlier run's gate) are reused
  // when this run brings no new source, or the same link: no agent call, nothing to re-approve.
  const saved = await readJsonIfValid(join(hackmangoDir(c.root), 'hackathon.json'), HackathonContext)
  const sameLink = !!(saved?.url && inputs.hackathonUrl && sameUrl(saved.url, inputs.hackathonUrl) && !inputs.hackathonText?.trim())
  let ctx: HackathonContext
  if (saved && (!hasSource || sameLink)) {
    ctx = saved
    if (!ctx.theme && inputs.theme) ctx.theme = inputs.theme
    c.meta.contextConfirmed = true
  } else if (!hasSource) {
    ctx = minimalContext(inputs)
    c.meta.contextConfirmed = true // nothing was parsed, so there is nothing to approve
  } else {
    const src = await contextSource({ url: inputs.hackathonUrl, text: inputs.hackathonText }, c.deps.readPages, (tool, summary) => {
      void c.emit({ type: 'agent_event', stage: 'context', tool, summary })
    })
    ctx = await c.agent('context', 'context', 'cheap', renderPrompt('context', src.vars), HackathonContext, src.tools)
    if (!ctx.url && inputs.hackathonUrl) ctx.url = inputs.hackathonUrl
    if (!ctx.theme && inputs.theme) ctx.theme = inputs.theme
  }
  // List mode: the user's pasted list is the source of truth for the statements.
  if (mode === 'list' && inputs.statementList) ctx.providedProblemStatements = parseStatementList(inputs.statementList)
  await writeJsonAtomic(c.path('context'), ctx, HackathonContext)
  return hasSource || saved ? 'done' : 'skipped'
}

/* ---------------------------------------------------------------- 2. search space */

const SEARCH_MODE: Record<RunMeta['mode'], string> = {
  theme: 'Mode "theme": decompose the theme into specific sub-areas.',
  open: "Mode \"open\": there is no theme. Derive the sub-areas from the user's insider access, skills and why-now shifts.",
  list: 'Mode "list": one sub-area per provided problem statement, and for each a `defaultApproach`: the obvious thing most teams will build.',
  own: "Mode \"own\": the user's own problem (below) is the first sub-area, then 3-5 adjacent contexts where the same pain shows up.",
}

const searchSpaceStage: Stage = async (c) => {
  const ctx = await c.context()
  const p = c.meta.inputs.profile
  const prompt = renderPrompt('searchspace', {
    mode: c.meta.mode,
    subAreaCount: c.meta.depth === 'deep' ? 'up to 12' : '6-8',
    modeInstructions: SEARCH_MODE[c.meta.mode] + (c.meta.mode === 'own' ? `\n\n<own_problem>\n${p.ownProblem}\n</own_problem>` : ''),
    context: ctx,
    profile: { hoursAvailable: p.hoursAvailable, teamSize: p.teamSize, skills: p.skills, interests: p.interests, insiderAccess: p.insiderAccess },
  })
  const out = await c.agent('searchspace', 'searchspace', 'standard', prompt, SearchSpaceOutput, [])
  out.subAreas = out.subAreas.slice(0, c.meta.depth === 'deep' ? 12 : 8)
  await writeJsonAtomic(c.path('searchspace'), out, SearchSpaceOutput)
}

/* ---------------------------------------------------------------- 3. evidence lenses */

const PASS2 = ' (second pass)\n\nThis is a second, independent pass. Use different queries, other communities and other phrasing than an obvious first search would.'

const lensesStage: Stage = async (c) => {
  const ctx = await c.context()
  const { subAreas } = await c.searchSpace()
  const p = c.meta.inputs.profile
  const parts = c.preset.lenses.flatMap((lens) =>
    Array.from({ length: c.preset.lensPasses }, (_, i) => ({ lens, pass: i + 1, part: i === 0 ? lens : `${lens}-${i + 1}` })),
  )

  await c.parts('lenses', parts, (x) => x.part, async ({ lens, pass, part }) => {
    const file = c.path('lenses', part)
    if (await readJsonIfValid(file, LensOutput)) return // resume: already done
    const passNote = pass > 1 ? PASS2 : ''
    const empty = (why: string) =>
      writeJsonAtomic(file, { lens, items: [], weak: true, droppedCount: 0, clicheList: [], whiteSpace: [] }, LensOutput).then(() => why)

    if (lens === 'insider' && !p.insiderAccess.trim()) return void (await empty('no insider access given'))
    if (lens === 'sponsor' && !ctx.sponsors.length) return void (await empty('no sponsors'))

    const vars: Record<LensName, () => Record<string, string | object>> = {
      pain: () => ({
        passNote,
        subAreas: (pass > 1 ? [...subAreas].reverse() : subAreas).map((s) => ({ name: s.name, complaintKeywords: s.complaintKeywords })),
      }),
      sponsor: () => ({ passNote, sponsors: ctx.sponsors }),
      saturation: () => ({ passNote, hackathonName: ctx.name, theme: ctx.theme ?? c.meta.inputs.theme ?? 'none' }),
      whynow: () => ({ passNote, searchSpace: subAreas.map((s) => ({ name: s.name, rationale: s.rationale })) }),
      insider: () => ({ insiderAccess: p.insiderAccess, skillsAndInterests: { skills: p.skills, interests: p.interests } }),
    }
    const prompt = renderPrompt(`lens-${lens}`, { ...vars[lens](), evidenceSchema: evidenceSchema(lens) })
    const raw = await c.agent('lenses', `lens:${part}`, 'standard', prompt, LensOutput, lens === 'insider' ? [] : WEB)

    let items = normalizeEvidence(raw.items, lens, pass)
    const web = items.filter((i) => i.url)
    if (web.length) {
      const verdicts = await c.deps.verify(web.map((i) => ({ url: i.url!, title: i.title })))
      items = applyVerdicts(items, verdicts).kept
    }
    const out: LensOutput = {
      lens,
      items,
      weak: items.length < 3,
      droppedCount: raw.items.length - items.length,
      clicheList: lens === 'saturation' ? raw.clicheList : [],
      whiteSpace: lens === 'saturation' ? raw.whiteSpace : [],
    }
    await writeJsonAtomic(file, out, LensOutput)
    for (const item of items) await c.emit({ type: 'evidence_found', item })
  })

  const outs = await c.lensOutputs()
  if (!outs.length || outs.every((o) => o.weak))
    throw new FinderStop(
      'weak_evidence',
      'Not enough evidence found. Try broadening your theme or adding more insider access, then start a new run.',
    )
}

/* ---------------------------------------------------------------- 4. generation */

/** Each generator sees a different slice so they cannot anchor on each other. */
export function evidenceSlice(gen: string, pool: EvidenceItem[]): EvidenceItem[] {
  const by = (l: LensName) => pool.filter((e) => e.lens === l)
  const pain = by('pain')
  const half = Math.ceil(pain.length / 2)
  const slices: Record<string, EvidenceItem[]> = {
    A: [...pain, ...by('insider')],
    B: [...by('sponsor'), ...by('whynow')],
    C: [...by('saturation'), ...pain.slice(0, 2)],
    D: pool,
    E: [...pain.slice(half), ...by('insider')],
    F: [...pain.filter((e) => e.workaround), ...by('insider')],
    G: [...pain.filter((e) => (e.recurrence ?? 0) >= 3), ...by('sponsor')],
    H: pool,
  }
  let slice = slices[gen] ?? pool
  // Quick runs have no sponsor/why-now lenses: fall back to the other half of the pain evidence.
  if (slice.length < 3) slice = [...slice, ...pain.slice(half), ...by('saturation')]
  if (slice.length < 3) slice = pool
  return [...new Map(slice.map((e) => [e.id, e])).values()]
}

/** Titles of every candidate in this run's ancestors (twists must not repeat them). */
async function ancestorCandidates(c: RunController): Promise<ProblemCandidate[]> {
  const out: ProblemCandidate[] = []
  let parentId = c.meta.parentRunId
  for (let depth = 0; parentId && depth < 20; depth++) {
    const parent = await readRun(c.root, parentId)
    if (!parent) break
    const dir = stagesDir(c.root, parentId)
    const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /^04-candidates-.+\.json$/.test(f))
    for (const f of files) {
      const o = await readJsonIfValid(join(dir, f), CandidatesOutput)
      if (o) out.push(...o.candidates)
    }
    parentId = parent.parentRunId
  }
  return out
}

const generateStage: Stage = async (c) => {
  const ctx = await c.context()
  const pool = [...(await c.evidencePool()).values()]
  const validIds = new Set(pool.map((e) => e.id))
  const lenses = await c.lensOutputs()
  const cliches = [...new Set(lenses.flatMap((o) => o.clicheList))]
  const whiteSpace = [...new Set(lenses.flatMap((o) => o.whiteSpace))]
  const seen = c.meta.twist ? [...new Set((await ancestorCandidates(c)).map((x) => x.title))] : []
  const { profile } = c.meta.inputs
  const gens = GENERATORS.slice(0, c.preset.generators)

  const modeInstructions = (() => {
    if (c.meta.mode === 'list')
      return `Mode "list": do not invent new problems. Every candidate must be one of the provided statements below. For each statement give \`defaultApproach\` (what most teams will build) and 2-3 candidates that keep the statement but take clearly different, less obvious angles (\`angleNote\`).\n\n<statements>\n${JSON.stringify(ctx.providedProblemStatements, null, 2)}\n</statements>`
    if (c.meta.mode === 'own')
      return `Mode "own": generate sharpened versions and narrower wedges of the user's own problem below, plus 2 adjacent pivots.\n\n<own_problem>\n${profile.ownProblem}\n</own_problem>`
    return whiteSpace.length ? `Underbuilt areas worth considering:\n<white_space>\n${JSON.stringify(whiteSpace)}\n</white_space>` : ''
  })()

  await c.parts('generate', gens, (g) => `generator ${g}`, async (gen) => {
    const file = c.path('generate', gen)
    const existing = await readJsonIfValid(file, CandidatesOutput)
    if (existing) return
    const slice = evidenceSlice(gen, pool)
    const prompt = renderPrompt('generate', {
      persona: PERSONAS[gen],
      evidenceSlice: slice.map(compactEvidence),
      clicheList: cliches.length ? cliches : ['(none found)'],
      seen: seen.length ? seen : ['(none)'],
      twistNote: c.meta.twist ? TWIST_NOTE[c.meta.twist] : '',
      modeInstructions,
      teamSize: profile.teamSize,
      hoursAvailable: profile.hoursAvailable,
      theme: ctx.theme ?? c.meta.inputs.theme ?? 'the hackathon',
      criteria: criteriaText(ctx),
      generator: gen,
    })
    const out = await c.agent('generate', `generate:${gen}`, 'standard', prompt, CandidatesOutput, [])
    const { kept } = sanitizeCandidates(out.candidates, gen, validIds)
    await writeJsonAtomic(file, { generator: gen, candidates: kept }, CandidatesOutput)
    for (const k of kept) await c.emit({ type: 'candidate_found', id: k.id, title: k.title })
  })

  if (!(await c.allCandidates()).length)
    throw new FinderStop('zero_results', 'No candidate survived: none cited valid evidence. Try a broader theme or add insider access.')
}

/* ---------------------------------------------------------------- 5. dedupe */

/** Parent finalists that a twist run keeps as incumbents, renamed so ids can't collide. */
async function incumbents(c: RunController): Promise<{ candidates: ProblemCandidate[]; checks: NoveltyCheck[] }> {
  if (!c.meta.parentRunId) return { candidates: [], checks: [] }
  const dir = stagesDir(c.root, c.meta.parentRunId)
  const fin = await readJsonIfValid(join(dir, '08-finalists.json'), FinalistsOutput)
  const nov = await readJsonIfValid(join(dir, '06-novelty.json'), NoveltyOutput)
  if (!fin || !nov) return { candidates: [], checks: [] }
  const rename = (id: string) => (id.startsWith('I-') ? id : `I-${id}`)
  const ids = new Set(fin.finalists.map((f) => f.candidateId))
  return {
    candidates: nov.candidates.filter((x) => ids.has(x.id)).map((x) => ({ ...x, id: rename(x.id), mergedFrom: [] })),
    checks: nov.checks.filter((x) => ids.has(x.candidateId)).map((x) => ({ ...x, candidateId: rename(x.candidateId) })),
  }
}

const dedupeStage: Stage = async (c) => {
  const all = await c.allCandidates()
  const byId = new Map(all.map((x) => [x.id, x]))
  const cap = c.preset.survivorsCap
  const prompt = renderPrompt('dedupe', { cap, candidates: all })
  const out = await c.agent('dedupe', 'dedupe', 'cheap', prompt, DedupedOutput, [])

  const used = new Set<string>()
  let survivors: ProblemCandidate[] = []
  for (const s of out.candidates) {
    const orig = byId.get(s.id)
    if (!orig || used.has(s.id)) continue // invented or repeated id
    used.add(s.id)
    survivors.push({
      ...s,
      evidenceIds: orig.evidenceIds, // the model may rephrase, not re-cite
      source: orig.source,
      mergedFrom: s.mergedFrom.filter((m) => byId.has(m) && m !== s.id),
    })
  }
  if (!survivors.length) survivors = all.slice(0, cap)
  survivors = survivors.slice(0, cap)
  for (const inc of (await incumbents(c)).candidates) if (!survivors.some((s) => s.id === inc.id)) survivors.push(inc)
  await writeJsonAtomic(c.path('dedupe'), { candidates: survivors }, DedupedOutput)
}

/* ---------------------------------------------------------------- 6. novelty */

const noveltyStage: Stage = async (c) => {
  const { candidates } = (await readJsonIfValid(c.path('dedupe'), DedupedOutput))!
  const inc = await incumbents(c)
  const checks = new Map<string, NoveltyCheck>()

  await c.parts('novelty', candidates, (x) => x.title, async (cand) => {
    const file = c.partPath(`06-novelty-${cand.id}.json`)
    const existing = await readJsonIfValid(file, NoveltyCheck)
    if (existing) return void checks.set(cand.id, existing)
    const copied = inc.checks.find((x) => x.candidateId === cand.id)
    if (copied) {
      await writeJsonAtomic(file, copied, NoveltyCheck)
      return void checks.set(cand.id, copied)
    }
    const prompt = renderPrompt('novelty', { candidate: cand, candidateId: cand.id })
    const raw = await c.agent('novelty', `novelty:${cand.id}`, 'standard', prompt, NoveltyCheck, WEB)
    const verdicts = raw.similar.length ? await c.deps.verify(raw.similar.map((s) => ({ url: s.url, title: s.name }))) : new Map()
    const check: NoveltyCheck = {
      ...raw,
      candidateId: cand.id,
      crowdedness: Math.min(5, Math.max(1, Math.round(raw.crowdedness))),
      similar: raw.similar.filter((s) => verdicts.get(s.url) !== false),
    }
    await writeJsonAtomic(file, check, NoveltyCheck)
    checks.set(cand.id, check)
  })

  // Saturated ideas are never kept silently: sharpen them or drop them.
  const out: NoveltyOutput = { checks: [], candidates: [], dropped: [], variants: [] }
  for (const cand of candidates) {
    const check = checks.get(cand.id)
    if (!check) {
      out.dropped.push({ candidateId: cand.id, reason: 'The novelty check failed.' })
      continue
    }
    if (check.crowdedness < 4) {
      out.candidates.push(cand)
      out.checks.push(check)
    } else if (check.sharperAngles.length) {
      const id = `${cand.id}-s`
      out.candidates.push({ ...cand, id, angleNote: check.sharperAngles[0], mergedFrom: [cand.id] })
      out.checks.push({ ...check, candidateId: id, gapNote: `Sharper angle: ${check.sharperAngles[0]}. ${check.gapNote}` })
      out.variants.push({ from: cand.id, to: id })
    } else out.dropped.push({ candidateId: cand.id, reason: `Saturated (crowdedness ${check.crowdedness}) with no sharper angle.` })
  }
  await writeJsonAtomic(c.path('novelty'), out, NoveltyOutput)
  if (!out.candidates.length)
    throw new FinderStop('zero_results', 'Every candidate turned out to be crowded. Try a twist, a narrower theme, or more insider access.')
}

/* ---------------------------------------------------------------- 7. tournament */

const tournamentStage: Stage = async (c) => {
  const nov = (await readJsonIfValid(c.path('novelty'), NoveltyOutput))!
  const evidence = await c.evidencePool()
  const ctx = await c.context()
  const crowd = new Map(nov.checks.map((x) => [x.candidateId, x]))
  const byId = new Map(nov.candidates.map((x) => [x.id, x]))

  const prior = await readJsonIfValid(c.path('tournament'), TournamentOutput)
  const entrants =
    prior?.entrants.length
      ? prior.entrants
      : [...nov.candidates]
          .sort((a, b) => seedScore(b, evidence, crowd.get(b.id)?.crowdedness ?? 3) - seedScore(a, evidence, crowd.get(a.id)?.crowdedness ?? 3))
          .slice(0, c.preset.tournamentSize)
          .map((x) => x.id)
  if (entrants.length < 2) {
    await writeJsonAtomic(c.path('tournament'), { ratings: Object.fromEntries(entrants.map((id) => [id, ELO_START])), rounds: [], entrants }, TournamentOutput)
    return 'skipped'
  }

  const state: TournamentOutput = prior ?? { ratings: Object.fromEntries(entrants.map((id) => [id, ELO_START])), rounds: [], entrants }
  const played = new Set(state.rounds.flatMap((r) => r.pairs.map((p) => [p.a, p.b].sort().join('|'))))
  const info = (id: string) => {
    const cand = byId.get(id)!
    const check = crowd.get(id)
    return {
      title: cand.title,
      statement: cand.statement,
      who: cand.who,
      currentWorkaround: cand.currentWorkaround,
      angleNote: cand.angleNote,
      evidence: cand.evidenceIds.map((e) => evidence.get(e)).filter(Boolean).map((e) => compactEvidence(e!)),
      novelty: check ? { crowdedness: check.crowdedness, gapNote: check.gapNote } : null,
    }
  }

  for (let round = state.rounds.length + 1; round <= c.preset.rounds; round++) {
    const pairs = swissPairs(round, entrants, state.ratings, played)
    const calls = JUDGE_PERSONAS.flatMap((persona) => (['AB', 'BA'] as const).map((order) => ({ persona, order })))
    const got = new Map<string, Judgment>() // `${persona}|${order}|${pairId}`
    let rejected = 0
    const allowed = (p: Pair) => new Set([...byId.get(p.a)!.evidenceIds, ...byId.get(p.b)!.evidenceIds])

    await c.parts('tournament', calls, (x) => `round ${round}: ${x.persona} (${x.order})`, async ({ persona, order }) => {
      const shown = pairs.map((p) => ({ pairId: p.pairId, A: info(order === 'AB' ? p.a : p.b), B: info(order === 'AB' ? p.b : p.a) }))
      const prompt = renderPrompt('judge', {
        persona,
        pairCount: pairs.length,
        hackathonName: ctx.name,
        criteria: criteriaText(ctx),
        hoursAvailable: c.meta.inputs.profile.hoursAvailable,
        pairs: shown,
      })
      const out = await c.agent('tournament', `judge:R${round}:${slug(persona)}:${order}`, 'strong', prompt, JudgeOutput, [])
      for (const j of out.judgments) {
        const pair = pairs.find((p) => p.pairId === j.pairId)
        const key = `${persona}|${order}|${j.pairId}`
        if (!pair || got.has(key)) continue
        if (!isCited(j, allowed(pair))) {
          rejected++
          continue
        }
        got.set(key, j)
      }
    })

    const judgments: TournamentOutput['rounds'][number]['judgments'] = []
    const outcomes: TournamentOutput['rounds'][number]['outcomes'] = []
    for (const pair of pairs) {
      played.add([pair.a, pair.b].sort().join('|'))
      for (const persona of JUDGE_PERSONAS) {
        const ab = got.get(`${persona}|AB|${pair.pairId}`)
        const ba = got.get(`${persona}|BA|${pair.pairId}`)
        if (ab) judgments.push({ ...ab, persona, order: 'AB' })
        if (ba) judgments.push({ ...ba, persona, order: 'BA' })
        const result: PairResult = combineOrders(ab, ba)
        applyResult(state.ratings, pair, result)
        outcomes.push({ pairId: pair.pairId, persona, result })
      }
    }
    state.rounds.push({ round, pairs, judgments, rejected, outcomes })
    await writeJsonAtomic(c.path('tournament'), state, TournamentOutput) // resumable per round
  }
}

/* ---------------------------------------------------------------- 8. finalize */

const finalizeStage: Stage = async (c) => {
  const nov = (await readJsonIfValid(c.path('novelty'), NoveltyOutput))!
  const tour = await readJsonIfValid(c.path('tournament'), TournamentOutput)
  const evidence = await c.evidencePool()
  const ctx = await c.context()
  const crowd = new Map(nov.checks.map((x) => [x.candidateId, x]))

  // Entrants are ranked by Elo; everyone else sits below them by seed score.
  const ranked = nov.candidates.map((cand) => ({
    id: cand.id,
    rating: tour?.ratings[cand.id] ?? ELO_START - 500 + seedScore(cand, evidence, crowd.get(cand.id)?.crowdedness ?? 3),
    cluster: clusterOf(cand.id.replace(/^I-/, '')),
    generator: cand.source.generator,
  }))
  const chosen = pickDiverse(ranked, 3)
  const byId = new Map(nov.candidates.map((x) => [x.id, x]))

  const prompt = renderPrompt('finalize', {
    count: chosen.length,
    hoursAvailable: c.meta.inputs.profile.hoursAvailable,
    ownModeNote:
      c.meta.mode === 'own'
        ? 'This is mode "own": the user brought their own problem. Also set `viability` (real | crowded | weak) for it, a `sharpenedStatement`, and 2 `wedgeAngles` (narrow first versions that are easier to win with).'
        : 'Set `viability` and `sharpenedStatement` to null and `wedgeAngles` to [].',
    finalists: chosen.map((r, i) => {
      const cand = byId.get(r.id)!
      return {
        rank: i + 1,
        rating: Math.round(r.rating),
        candidate: cand,
        evidence: cand.evidenceIds.map((e) => evidence.get(e)).filter(Boolean),
        novelty: crowd.get(r.id) ?? null,
      }
    }),
    context: { name: ctx.name, theme: ctx.theme, judgingCriteria: ctx.judgingCriteria, sponsors: ctx.sponsors },
  })
  const out = await c.agent('finalize', 'finalize', 'strong', prompt, FinalistsOutput, [])

  // The server, not the model, decides which candidates are finalists and in what order.
  const fromAgent = new Map(out.finalists.map((f) => [f.candidateId, f]))
  const finalists = chosen
    .map((r) => ({ r, f: fromAgent.get(r.id) }))
    .filter((x) => x.f)
    .map(({ r, f }, i) => {
      const cand = byId.get(r.id)!
      const own = new Set(cand.evidenceIds)
      const top = f!.topEvidenceIds.filter((e) => own.has(e))
      return {
        ...f!,
        rank: i + 1,
        recommended: false,
        topEvidenceIds: (top.length ? top : cand.evidenceIds).slice(0, 3),
        crowdedness: crowd.get(r.id)?.crowdedness ?? f!.crowdedness,
      }
    })
  if (!finalists.length) throw new Error('The finalize step returned none of the chosen candidates.')
  const rec = out.finalists.find((f) => f.recommended && finalists.some((x) => x.candidateId === f.candidateId))
  ;(finalists.find((f) => f.candidateId === rec?.candidateId) ?? finalists[0]).recommended = true

  const isOwn = c.meta.mode === 'own'
  await writeJsonAtomic(
    c.path('finalize'),
    {
      finalists,
      viability: isOwn ? out.viability : null,
      sharpenedStatement: isOwn ? out.sharpenedStatement : null,
      wedgeAngles: isOwn ? out.wedgeAngles.slice(0, 3) : [],
    },
    FinalistsOutput,
  )
}

const STAGES: Record<StageId, Stage> = {
  context: contextStage,
  searchspace: searchSpaceStage,
  lenses: lensesStage,
  generate: generateStage,
  dedupe: dedupeStage,
  novelty: noveltyStage,
  tournament: tournamentStage,
  finalize: finalizeStage,
}

/** Ensures the stage folder exists before parallel parts write into it. */
export const ensureStagesDir = (root: string, runId: string) => mkdir(stagesDir(root, runId), { recursive: true })
