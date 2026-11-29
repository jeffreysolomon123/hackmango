// Depth presets and the run-plan estimate shown before a run starts (spec §6, §10).

import type { Depth, FinderMode, LensName, StageId } from './schemas.ts'

export type DepthPreset = {
  lenses: LensName[]
  lensPasses: number // deep runs every lens twice with different query sets
  generators: number
  survivorsCap: number // after dedupe
  tournamentSize: number
  rounds: number
}

export const DEPTH_PRESETS: Record<Depth, DepthPreset> = {
  quick: { lenses: ['pain', 'saturation', 'insider'], lensPasses: 1, generators: 3, survivorsCap: 8, tournamentSize: 5, rounds: 2 },
  standard: {
    lenses: ['pain', 'saturation', 'insider', 'sponsor', 'whynow'],
    lensPasses: 1,
    generators: 5,
    survivorsCap: 12,
    tournamentSize: 8,
    rounds: 3,
  },
  deep: {
    lenses: ['pain', 'saturation', 'insider', 'sponsor', 'whynow'],
    lensPasses: 2,
    generators: 8,
    survivorsCap: 16,
    tournamentSize: 8,
    rounds: 4,
  },
}

/** Tournament judge personas (spec §6, stage 7). */
export const JUDGE_PERSONAS = ['hackathon judge', 'target user', 'skeptical engineer'] as const

/**
 * Rough minutes per agent call, for the preview only. Calls run 3 at a time by default.
 * Measured on a real quick run (Claude Code 2.1.326): 30 calls, mean 37s, 7.6 min total.
 */
const MINUTES_PER_CALL = 0.75

export type RunPlan = {
  stages: { stage: StageId; calls: number; note: string }[]
  totalCalls: number
  estimatedMinutes: { low: number; high: number }
  concurrency: number
}

export function estimatePlan(
  mode: FinderMode,
  depth: Depth,
  opts: { hasContextSource: boolean; concurrency?: number },
): RunPlan {
  const p = DEPTH_PRESETS[depth]
  const concurrency = opts.concurrency ?? 3
  const lensCalls = p.lenses.length * p.lensPasses
  // list mode re-angles the given statements instead of free generation, but still uses N generator calls
  const generators = p.generators
  // order swapping: each persona judges every round twice (AB and BA)
  const tournamentCalls = p.rounds * JUDGE_PERSONAS.length * 2

  const stages: RunPlan['stages'] = [
    {
      stage: 'context',
      calls: opts.hasContextSource ? 1 : 0,
      note: opts.hasContextSource ? 'Read the hackathon page; you confirm the result' : 'No URL or text: minimal context',
    },
    { stage: 'searchspace', calls: 1, note: mode === 'list' ? 'One area per given statement' : 'Split into specific sub-areas' },
    { stage: 'lenses', calls: lensCalls, note: `${p.lenses.join(', ')}${p.lensPasses > 1 ? ', two passes' : ''}` },
    { stage: 'generate', calls: generators, note: `${generators} isolated generators, 6 candidates each` },
    { stage: 'dedupe', calls: 1, note: `Merge duplicates, keep up to ${p.survivorsCap}` },
    { stage: 'novelty', calls: p.survivorsCap, note: 'Check Devpost, GitHub, Product Hunt per candidate' },
    { stage: 'tournament', calls: tournamentCalls, note: `Top ${p.tournamentSize}, ${p.rounds} rounds, 3 judges, both orders` },
    { stage: 'finalize', calls: 1, note: '1 recommended + 2 alternatives' },
  ]
  const totalCalls = stages.reduce((a, s) => a + s.calls, 0)
  const serialMinutes = (totalCalls * MINUTES_PER_CALL) / concurrency
  return {
    stages,
    totalCalls,
    estimatedMinutes: { low: Math.max(1, Math.round(serialMinutes * 0.6)), high: Math.round(serialMinutes * 1.6) },
    concurrency,
  }
}
