import { describe, expect, it } from 'vitest'
import { DEPTH_PRESETS, estimatePlan } from './plan.ts'
import {
  CreateRunRequest,
  EvidenceItem,
  Finalist,
  FinalistsOutput,
  FinderEvent,
  HackathonContext,
  Judgment,
  LensOutput,
  NoveltyCheck,
  ProblemCandidate,
  RunInputs,
  RunMeta,
  SearchSpaceOutput,
  SelectedProblem,
  TournamentOutput,
  UserProfile,
} from './schemas.ts'
import {
  insiderEvidence,
  validCandidate,
  validContext,
  validCreateRun,
  validEvidence,
  validFinalist,
  validInputs,
  validNovelty,
  validProfile,
  validRunMeta,
} from './schemas.fixtures.ts'

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  expect(schema.safeParse(v).success, JSON.stringify(v).slice(0, 120)).toBe(true)
const bad = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  expect(schema.safeParse(v).success, JSON.stringify(v).slice(0, 120)).toBe(false)

describe('HackathonContext', () => {
  it('accepts a full context and nullable unknowns', () => {
    ok(HackathonContext, validContext)
    ok(HackathonContext, { ...validContext, url: null, deadline: null, platform: null, theme: null, teamLimits: null })
  })
  it('rejects bad url, confidence out of range, missing arrays', () => {
    bad(HackathonContext, { ...validContext, url: 'not a url' })
    bad(HackathonContext, { ...validContext, confidence: 1.2 })
    bad(HackathonContext, { ...validContext, confidence: -0.1 })
    const { sponsors: _s, ...noSponsors } = validContext
    bad(HackathonContext, noSponsors)
  })
})

describe('UserProfile and RunInputs', () => {
  it('accepts valid', () => {
    ok(UserProfile, validProfile)
    ok(RunInputs, validInputs)
  })
  it('rejects non-positive hours, fractional team size', () => {
    bad(UserProfile, { ...validProfile, hoursAvailable: 0 })
    bad(UserProfile, { ...validProfile, teamSize: 2.5 })
    bad(UserProfile, { ...validProfile, teamSize: 0 })
    bad(RunInputs, { ...validInputs, hackathonUrl: 'ftp//nope' })
  })
})

describe('EvidenceItem', () => {
  it('accepts web and insider evidence', () => {
    ok(EvidenceItem, validEvidence)
    ok(EvidenceItem, insiderEvidence)
  })
  it('rejects unknown lens or source, bad recurrence, bad url', () => {
    bad(EvidenceItem, { ...validEvidence, lens: 'vibes' })
    bad(EvidenceItem, { ...validEvidence, sourceType: 'tiktok' })
    bad(EvidenceItem, { ...validEvidence, recurrence: 6 })
    bad(EvidenceItem, { ...validEvidence, recurrence: 0 })
    bad(EvidenceItem, { ...validEvidence, url: 'reddit.com/r/x' })
  })
})

describe('ProblemCandidate', () => {
  it('accepts valid and defaults mergedFrom', () => {
    ok(ProblemCandidate, validCandidate)
    const { mergedFrom: _m, ...noMerged } = validCandidate
    expect(ProblemCandidate.parse(noMerged).mergedFrom).toEqual([])
  })
  it('rejects zero evidence ids and out-of-range typicality', () => {
    bad(ProblemCandidate, { ...validCandidate, evidenceIds: [] })
    bad(ProblemCandidate, { ...validCandidate, source: { ...validCandidate.source, selfReportedTypicality: 1.5 } })
  })
})

describe('NoveltyCheck', () => {
  it('accepts valid', () => ok(NoveltyCheck, validNovelty))
  it('rejects crowdedness outside 1-5 and similar items without a real url', () => {
    bad(NoveltyCheck, { ...validNovelty, crowdedness: 0 })
    bad(NoveltyCheck, { ...validNovelty, crowdedness: 6 })
    bad(NoveltyCheck, { ...validNovelty, similar: [{ ...validNovelty.similar[0], url: 'n/a' }] })
  })
})

describe('Finalist and FinalistsOutput', () => {
  it('accepts valid', () => {
    ok(Finalist, validFinalist)
    ok(FinalistsOutput, { finalists: [validFinalist, { ...validFinalist, rank: 2, recommended: false }] })
  })
  it('rejects more than 3 top evidence ids, more than 3 finalists, non-integer rank', () => {
    bad(Finalist, { ...validFinalist, topEvidenceIds: ['a', 'b', 'c', 'd'] })
    bad(Finalist, { ...validFinalist, rank: 1.5 })
    bad(FinalistsOutput, { finalists: [validFinalist, validFinalist, validFinalist, validFinalist] })
  })
})

describe('stage outputs', () => {
  it('SearchSpaceOutput needs at least one sub-area', () => {
    ok(SearchSpaceOutput, { subAreas: [{ name: 'a', rationale: 'b', complaintKeywords: ['c'] }] })
    bad(SearchSpaceOutput, { subAreas: [] })
  })
  it('LensOutput defaults weak/clicheList/whiteSpace', () => {
    const parsed = LensOutput.parse({ lens: 'pain', items: [validEvidence] })
    expect(parsed).toMatchObject({ weak: false, clicheList: [], whiteSpace: [] })
    bad(LensOutput, { lens: 'pain', items: [{ ...validEvidence, quote: 42 }] })
  })
  it('Judgment and TournamentOutput', () => {
    const j = { pairId: 'p1', winner: 'A', confidence: 0.7, reasons: ['stronger evidence'], citedEvidenceIds: ['E-pain-001'] }
    ok(Judgment, j)
    bad(Judgment, { ...j, winner: 'C' })
    ok(TournamentOutput, {
      ratings: { 'C-a-01': 1016 },
      rounds: [{ round: 1, pairs: [{ pairId: 'p1', a: 'C-a-01', b: 'C-b-01' }], judgments: [{ ...j, persona: 'target user', order: 'AB' }] }],
    })
    bad(TournamentOutput, { ratings: { x: 'high' }, rounds: [] })
  })
})

describe('RunMeta', () => {
  it('accepts a fresh run', () => ok(RunMeta, validRunMeta()))
  it('rejects a missing stage, unknown status', () => {
    const m = validRunMeta()
    const { finalize: _f, ...missing } = m.stages
    bad(RunMeta, { ...m, stages: missing })
    bad(RunMeta, { ...m, status: 'paused' })
    bad(RunMeta, { ...m, stages: { ...m.stages, context: { ...m.stages.context, status: 'thinking' } } })
  })
})

describe('FinderEvent', () => {
  const at = '2026-11-27T18:32:05.000Z'
  it('accepts every event type', () => {
    for (const e of [
      { type: 'run_started', at },
      { type: 'stage_started', at, stage: 'lenses' },
      { type: 'stage_progress', at, stage: 'lenses', done: 1, total: 3, label: 'pain' },
      { type: 'agent_event', at, stage: 'lenses', tool: 'WebSearch', summary: 'site:reddit.com flood alert late' },
      { type: 'evidence_found', at, item: validEvidence },
      { type: 'candidate_found', at, id: 'C-a-01', title: 'x' },
      { type: 'stage_done', at, stage: 'lenses', status: 'done' },
      { type: 'gate_waiting', at, gate: 'context' },
      { type: 'run_done', at },
      { type: 'run_failed', at, message: 'x' },
      { type: 'run_cancelled', at },
      { type: 'run_interrupted', at, reason: 'restart' },
      { type: 'error', at, stage: null, message: 'x', recoverable: true },
    ])
      ok(FinderEvent, e)
  })
  it('rejects unknown types and wrong payloads', () => {
    bad(FinderEvent, { type: 'run_paused', at })
    bad(FinderEvent, { type: 'stage_started', at, stage: 'stage9' })
    bad(FinderEvent, { type: 'evidence_found', at, item: { id: 'x' } })
    bad(FinderEvent, { type: 'run_started' })
  })
})

describe('SelectedProblem', () => {
  it('accepts a handoff and rejects one without the hackathon context', () => {
    const s = {
      selectedAt: '2026-11-27T19:00:00.000Z',
      runId: '20261127-183205-a1b2c3',
      candidate: validCandidate,
      finalist: validFinalist,
      evidence: [validEvidence],
      novelty: validNovelty,
      hackathon: validContext,
      profile: validProfile,
    }
    ok(SelectedProblem, s)
    const { hackathon: _h, ...noContext } = s
    bad(SelectedProblem, noContext)
  })
})

describe('CreateRunRequest mode rules', () => {
  it('accepts a theme run', () => ok(CreateRunRequest, validCreateRun))
  it('theme needs a theme, url or pasted text', () => {
    bad(CreateRunRequest, { ...validCreateRun, inputs: { ...validInputs, theme: null, hackathonUrl: null, hackathonText: '  ' } })
    ok(CreateRunRequest, { ...validCreateRun, inputs: { ...validInputs, theme: null, hackathonUrl: null, hackathonText: 'rules…' } })
  })
  it('open needs nothing extra', () =>
    ok(CreateRunRequest, { ...validCreateRun, mode: 'open', inputs: { ...validInputs, theme: null, hackathonUrl: null } }))
  it('list needs the statement list', () => {
    bad(CreateRunRequest, { ...validCreateRun, mode: 'list' })
    ok(CreateRunRequest, { ...validCreateRun, mode: 'list', inputs: { ...validInputs, statementList: '1. A\n2. B' } })
  })
  it('own needs the user problem', () => {
    bad(CreateRunRequest, { ...validCreateRun, mode: 'own' })
    ok(CreateRunRequest, {
      ...validCreateRun,
      mode: 'own',
      inputs: { ...validInputs, profile: { ...validProfile, ownProblem: 'Our pantry runs out of stock unseen.' } },
    })
  })
  it('rejects unknown depth', () => bad(CreateRunRequest, { ...validCreateRun, depth: 'extreme' }))
})

describe('run plan', () => {
  it('quick: 3 lenses, 3 generators, 2 rounds x 3 judges x 2 orders', () => {
    const plan = estimatePlan('theme', 'quick', { hasContextSource: true })
    const calls = Object.fromEntries(plan.stages.map((s) => [s.stage, s.calls]))
    expect(calls).toMatchObject({ context: 1, searchspace: 1, lenses: 3, generate: 3, dedupe: 1, novelty: 8, tournament: 12, finalize: 1 })
    expect(plan.totalCalls).toBe(30)
    expect(plan.estimatedMinutes.low).toBeLessThanOrEqual(plan.estimatedMinutes.high)
  })
  it('no context source means no context call; deep doubles lens passes', () => {
    expect(estimatePlan('open', 'quick', { hasContextSource: false }).stages[0].calls).toBe(0)
    const deep = estimatePlan('theme', 'deep', { hasContextSource: true })
    expect(deep.stages.find((s) => s.stage === 'lenses')!.calls).toBe(DEPTH_PRESETS.deep.lenses.length * 2)
  })
})
