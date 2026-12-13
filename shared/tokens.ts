// Projected token use for every action that runs an agent.
//
// Each agent call has a "kind" (the first part of its tag: "lens:pain" -> "lens").
// A projection is a list of calls by kind; each kind costs either the measured
// average of past calls on this machine (once there are enough of them) or a
// baseline guess. Tokens = input + cache writes + cache reads + output, the same
// sum the ledger measures, so projections and measurements line up. Each agent
// (Claude Code, Codex, Antigravity) has its own measurements.

export type TokenUsage = { input: number; output: number; cacheRead: number; cacheWrite: number }

export const totalTokens = (u: TokenUsage) => u.input + u.output + u.cacheRead + u.cacheWrite

export const CALL_KINDS = [
  'context',
  'searchspace',
  'lens',
  'generate',
  'dedupe',
  'novelty',
  'judge',
  'finalize',
  'chat',
  'blueprint',
  'deck',
  'build',
] as const
export type CallKind = (typeof CALL_KINDS)[number]

/** The kind of an agent call from its tag ("judge:R1:target-user:AB" -> "judge"). */
export function kindOfTag(tag: string): CallKind | null {
  const head = tag.split(':')[0]
  if (head === 'blueprint' && tag === 'blueprint:chat') return 'chat'
  if (head === 'deck' && tag === 'deck:chat') return 'chat'
  return (CALL_KINDS as readonly string[]).includes(head) ? (head as CallKind) : null
}

/**
 * Baseline tokens per call, before anything has been measured. Every Claude Code
 * process re-reads its system prompt on each turn (mostly cache reads), so even a
 * short structured answer is tens of thousands; calls with web tools take several
 * turns, and a Build task is a long coding session.
 */
export const BASELINE_TOKENS: Record<CallKind, number> = {
  context: 60_000,
  searchspace: 30_000,
  lens: 140_000,
  generate: 40_000,
  dedupe: 35_000,
  novelty: 110_000,
  judge: 35_000,
  finalize: 45_000,
  chat: 40_000,
  blueprint: 90_000,
  deck: 70_000,
  build: 600_000,
}

/** Agents hackmate can drive. */
export type TokenAgent = 'claude-code' | 'codex' | 'antigravity'

/**
 * Baselines are for Claude Code. The others start from a scaled guess until their
 * own calls are measured: Codex sends a much smaller system prompt per turn, and
 * Antigravity reports cache reads separately and re-reads less per step. Guesses.
 */
export const AGENT_BASELINE_SCALE: Record<TokenAgent, number> = { 'claude-code': 1, codex: 0.6, antigravity: 0.8 }

export const AGENT_LABEL: Record<TokenAgent, string> = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }

/** Measured calls of a kind needed before the average replaces the baseline. */
export const MIN_SAMPLES = 3

export type KindRate = { calls: number; avgTokens: number }
/** Measured averages from GET /api/tokens. */
export type TokenRates = Partial<Record<CallKind, KindRate>>

export type TokenStats = {
  /** The agent the rates belong to (the one that runs the pipeline). */
  agent: TokenAgent
  rates: TokenRates
  /** Tokens measured since the server started, and in total on this machine. */
  spent: { session: number; total: number }
  mock: boolean
}

export type CallCount = { kind: CallKind; count: number }

export type Projection = {
  tokens: number
  calls: number
  /** Share of the projected tokens that comes from measured averages (0..1). */
  measured: number
  rows: { kind: CallKind; count: number; perCall: number; tokens: number; measured: boolean }[]
}

export function perCallTokens(kind: CallKind, rates: TokenRates | undefined, agent: TokenAgent = 'claude-code'): { tokens: number; measured: boolean } {
  const r = rates?.[kind]
  return r && r.calls >= MIN_SAMPLES
    ? { tokens: r.avgTokens, measured: true }
    : { tokens: Math.round(BASELINE_TOKENS[kind] * (AGENT_BASELINE_SCALE[agent] ?? 1)), measured: false }
}

export function project(calls: CallCount[], rates?: TokenRates, agent: TokenAgent = 'claude-code'): Projection {
  const rows = calls
    .filter((c) => c.count > 0)
    .map((c) => {
      const per = perCallTokens(c.kind, rates, agent)
      return { kind: c.kind, count: c.count, perCall: per.tokens, tokens: per.tokens * c.count, measured: per.measured }
    })
  const tokens = rows.reduce((a, r) => a + r.tokens, 0)
  const measuredTokens = rows.filter((r) => r.measured).reduce((a, r) => a + r.tokens, 0)
  return { tokens, calls: rows.reduce((a, r) => a + r.count, 0), measured: tokens ? measuredTokens / tokens : 0, rows }
}

/* ------------------------------------------------------------- per action */

/** Finder run stages -> call kinds (the stage ids of shared/finder/plan.ts). */
const FINDER_STAGE_KIND: Record<string, CallKind> = {
  context: 'context',
  searchspace: 'searchspace',
  lenses: 'lens',
  generate: 'generate',
  dedupe: 'dedupe',
  novelty: 'novelty',
  tournament: 'judge',
  finalize: 'finalize',
}

export const finderCalls = (stages: { stage: string; calls: number }[]): CallCount[] =>
  stages.flatMap((s) => (FINDER_STAGE_KIND[s.stage] ? [{ kind: FINDER_STAGE_KIND[s.stage], count: s.calls }] : []))

/** A typical Finder run when its depth is not known yet (the standard preset). */
export const FINDER_STANDARD_CALLS: CallCount[] = [
  { kind: 'context', count: 1 },
  { kind: 'searchspace', count: 1 },
  { kind: 'lens', count: 5 },
  { kind: 'generate', count: 5 },
  { kind: 'dedupe', count: 1 },
  { kind: 'novelty', count: 12 },
  { kind: 'judge', count: 18 },
  { kind: 'finalize', count: 1 },
]

export const intakeCalls = (): CallCount[] => [{ kind: 'context', count: 1 }]
/** Blueprint: strategy then plan; `steps` is how many are left to draft. */
export const blueprintCalls = (steps = 2): CallCount[] => [{ kind: 'blueprint', count: steps }]
/** Build: one coding-agent process per task left. */
export const buildCalls = (tasks: number): CallCount[] => [{ kind: 'build', count: tasks }]
export const deckCalls = (): CallCount[] => [{ kind: 'deck', count: 1 }]
export const chatCalls = (): CallCount[] => [{ kind: 'chat', count: 1 }]

/* ------------------------------------------------------------- formatting */

/** 1234 -> "1.2k", 2_400_000 -> "2.4M". */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n))
  if (n < 1_000_000) return `${n < 10_000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') : Math.round(n / 1000)}k`
  return `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0).replace(/\.0$/, '')}M`
}
