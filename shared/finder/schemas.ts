// Problem Finder data model. Defined once with zod; client and server both import
// from here and use the inferred types. Spec: docs/hackmate-finder-spec.md §4.

import { z } from 'zod'

/* ------------------------------------------------------------------ enums */

export const FinderMode = z.enum(['theme', 'open', 'list', 'own'])
export type FinderMode = z.infer<typeof FinderMode>

export const Depth = z.enum(['quick', 'standard', 'deep'])
export type Depth = z.infer<typeof Depth>

export const StageStatus = z.enum(['pending', 'running', 'done', 'failed', 'interrupted', 'skipped'])
export type StageStatus = z.infer<typeof StageStatus>

/** Run-level status. `waiting` = paused at an approval gate (context review). */
export const RunStatus = z.enum(['created', 'running', 'waiting', 'done', 'failed', 'cancelled', 'interrupted'])
export type RunStatus = z.infer<typeof RunStatus>

/** Pipeline stages in order (spec §6). Stage 0, intake, is UI only and not a run stage. */
export const STAGE_IDS = ['context', 'searchspace', 'lenses', 'generate', 'dedupe', 'novelty', 'tournament', 'finalize'] as const
export const StageId = z.enum(STAGE_IDS)
export type StageId = z.infer<typeof StageId>

export const LensName = z.enum(['pain', 'sponsor', 'saturation', 'whynow', 'insider'])
export type LensName = z.infer<typeof LensName>

export const ModelTier = z.enum(['cheap', 'standard', 'strong'])
export type ModelTier = z.infer<typeof ModelTier>

export const Twist = z.enum(['local', 'technical', 'social', 'riskier'])
export type Twist = z.infer<typeof Twist>

/* ------------------------------------------------------------------ inputs */

export const HackathonContext = z.object({
  name: z.string(),
  platform: z.string().nullable(), // devpost, devfolio, other
  url: z.string().url().nullable(),
  deadline: z.string().nullable(), // ISO if known
  theme: z.string().nullable(),
  providedProblemStatements: z.array(z.object({ id: z.string(), title: z.string(), text: z.string() })),
  judgingCriteria: z.array(
    z.object({ name: z.string(), weight: z.number().nullable(), description: z.string().nullable() }),
  ),
  sponsors: z.array(z.object({ name: z.string(), tech: z.array(z.string()), prizeTrack: z.string().nullable() })),
  submissionRequirements: z.array(z.string()),
  /** Not in the spec's model: prizes, for the Intake page and prize-track strategy. Old files have none. */
  prizes: z.array(z.object({ name: z.string(), value: z.string().nullable(), sponsor: z.string().nullable() })).default([]),
  teamLimits: z.string().nullable(),
  missingFields: z.array(z.string()),
  confidence: z.number().min(0).max(1),
})
export type HackathonContext = z.infer<typeof HackathonContext>

export const UserProfile = z.object({
  hoursAvailable: z.number().positive(),
  teamSize: z.number().int().positive(),
  skills: z.array(z.string()),
  interests: z.array(z.string()),
  insiderAccess: z.string(), // communities, jobs, local context, daily tools, problems personally hit
  ownProblem: z.string().nullable(), // only for mode "own"
})
export type UserProfile = z.infer<typeof UserProfile>

/** What the intake form sends. Which fields are required depends on the mode (see CreateRunRequest). */
export const RunInputs = z.object({
  hackathonUrl: z.string().url().nullable(),
  hackathonText: z.string().nullable(), // pasted page text
  theme: z.string().nullable(), // mode "theme"
  statementList: z.string().nullable(), // mode "list": the pasted list
  profile: UserProfile,
})
export type RunInputs = z.infer<typeof RunInputs>

/* ------------------------------------------------------------------ evidence and candidates */

export const EvidenceItem = z.object({
  id: z.string(), // e.g. "E-pain-007"
  lens: LensName,
  sourceType: z.enum(['hn', 'reddit', 'github', 'review', 'forum', 'docs', 'news', 'devpost', 'web', 'user']),
  url: z.string().url().nullable(), // null only for lens "insider"
  title: z.string(),
  quote: z.string(), // <= 25 words
  date: z.string().nullable(),
  summary: z.string(),
  // pain-lens fields
  who: z.string().nullable(),
  situation: z.string().nullable(),
  workaround: z.string().nullable(), // null = just venting, weaker signal
  recurrence: z.number().min(1).max(5).nullable(),
  verified: z.boolean().nullable(), // set by the server's verification step
})
export type EvidenceItem = z.infer<typeof EvidenceItem>

export const ProblemCandidate = z.object({
  id: z.string(),
  title: z.string(), // <= 8 words
  statement: z.string(),
  who: z.string(),
  currentWorkaround: z.string(),
  whyUnsolved: z.string(),
  angleNote: z.string(),
  defaultApproach: z.string().nullable(),
  evidenceIds: z.array(z.string()).min(1),
  source: z.object({
    generator: z.string(),
    lens: z.string(),
    selfReportedTypicality: z.number().min(0).max(1).nullable(),
  }),
  mergedFrom: z.array(z.string()).default([]),
})
export type ProblemCandidate = z.infer<typeof ProblemCandidate>

export const NoveltyCheck = z.object({
  candidateId: z.string(),
  similar: z.array(
    z.object({
      url: z.string().url(),
      name: z.string(),
      similarity: z.number().min(0).max(1),
      whatTheyDoDifferently: z.string(),
    }),
  ),
  crowdedness: z.number().min(1).max(5), // 1 = empty space, 5 = saturated
  gapNote: z.string(),
  sharperAngles: z.array(z.string()).default([]), // only if crowdedness >= 4, so agents often leave it out
})
export type NoveltyCheck = z.infer<typeof NoveltyCheck>

export const Finalist = z.object({
  candidateId: z.string(),
  rank: z.number().int(),
  recommended: z.boolean(),
  oneLiner: z.string(),
  /** Not in the spec's model: a crisp 1-2 sentence description shown under the statement. */
  summary: z.string().default(''),
  who: z.string(),
  today: z.string(), // current workaround
  whyUnsolved: z.string(),
  topEvidenceIds: z.array(z.string()).max(3),
  noveltyNote: z.string(),
  crowdedness: z.number().min(1).max(5),
  hackathonFit: z.array(z.object({ criterion: z.string(), fit: z.string() })),
  feasibility: z.object({ hoursNeeded: z.number(), fitsHoursAvailable: z.boolean(), notes: z.string() }),
  demoGoldenPath: z.string(),
  risks: z.array(z.string()),
  whyThisRank: z.string(),
})
export type Finalist = z.infer<typeof Finalist>

/* ------------------------------------------------------------------ stage outputs (files in stages/) */

export const SubArea = z.object({
  name: z.string(),
  rationale: z.string(),
  complaintKeywords: z.array(z.string()),
  defaultApproach: z.string().nullable().default(null), // list mode: what most teams will build
})
export type SubArea = z.infer<typeof SubArea>

export const SearchSpaceOutput = z.object({ subAreas: z.array(SubArea).min(1) })
export type SearchSpaceOutput = z.infer<typeof SearchSpaceOutput>

export const LensOutput = z.object({
  lens: LensName,
  items: z.array(EvidenceItem),
  weak: z.boolean().default(false), // fewer than 3 usable items (spec §10)
  /** Items removed by the server: dead or unrelated links, missing URLs, duplicates. */
  droppedCount: z.number().int().nonnegative().default(0),
  // saturation lens only
  clicheList: z.array(z.string()).default([]),
  whiteSpace: z.array(z.string()).default([]),
})
export type LensOutput = z.infer<typeof LensOutput>

export const CandidatesOutput = z.object({ generator: z.string(), candidates: z.array(ProblemCandidate) })
export type CandidatesOutput = z.infer<typeof CandidatesOutput>

export const DedupedOutput = z.object({ candidates: z.array(ProblemCandidate) })
export type DedupedOutput = z.infer<typeof DedupedOutput>

export const NoveltyOutput = z.object({
  checks: z.array(NoveltyCheck),
  /** Candidates still in play after the check: saturated ones are replaced by a sharper variant or dropped. */
  candidates: z.array(ProblemCandidate).default([]),
  dropped: z.array(z.object({ candidateId: z.string(), reason: z.string() })).default([]),
  variants: z.array(z.object({ from: z.string(), to: z.string() })).default([]),
})
export type NoveltyOutput = z.infer<typeof NoveltyOutput>

export const Judgment = z.object({
  pairId: z.string(),
  winner: z.enum(['A', 'B', 'tie']),
  confidence: z.number().min(0).max(1),
  reasons: z.array(z.string()),
  citedEvidenceIds: z.array(z.string()),
})
export type Judgment = z.infer<typeof Judgment>

/** What one judge call returns: one judgment per pair in the batch (spec §9.11). */
export const JudgeOutput = z.object({ judgments: z.array(Judgment) })
export type JudgeOutput = z.infer<typeof JudgeOutput>

export const TournamentOutput = z.object({
  ratings: z.record(z.string(), z.number()), // candidateId -> Elo
  rounds: z.array(
    z.object({
      round: z.number().int(),
      pairs: z.array(z.object({ pairId: z.string(), a: z.string(), b: z.string() })),
      judgments: z.array(Judgment.extend({ persona: z.string(), order: z.enum(['AB', 'BA']) })),
      /** Judgments thrown out for citing no (valid) evidence. */
      rejected: z.number().int().nonnegative().default(0),
      /** Per pair and persona: the combined verdict after order swapping. */
      outcomes: z
        .array(z.object({ pairId: z.string(), persona: z.string(), result: z.enum(['a', 'b', 'tie', 'none']) }))
        .default([]),
    }),
  ),
  /** Candidates that entered the tournament, best seed first. */
  entrants: z.array(z.string()).default([]),
})
export type TournamentOutput = z.infer<typeof TournamentOutput>

export const FinalistsOutput = z.object({
  finalists: z.array(Finalist).max(3),
  // own mode only (spec §9.12)
  viability: z.enum(['real', 'crowded', 'weak']).nullable().default(null),
  sharpenedStatement: z.string().nullable().default(null),
  wedgeAngles: z.array(z.string()).default([]),
})
export type FinalistsOutput = z.infer<typeof FinalistsOutput>

/* ------------------------------------------------------------------ run metadata */

export const StageState = z.object({
  status: StageStatus,
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  error: z.string().nullable(),
  /** Sub-progress, e.g. 3 of 5 generators done. */
  progress: z.object({ done: z.number().int(), total: z.number().int() }).nullable(),
})
export type StageState = z.infer<typeof StageState>

export const ModelConfig = z.object({
  cheap: z.string(),
  standard: z.string(),
  strong: z.string(),
})
export type ModelConfig = z.infer<typeof ModelConfig>

export const RunMeta = z.object({
  id: z.string(),
  parentRunId: z.string().nullable(), // set for twist runs (a retired feature; old runs still carry it)
  twist: Twist.nullable(),
  mode: FinderMode,
  depth: Depth,
  status: RunStatus,
  createdAt: z.string(),
  updatedAt: z.string(),
  stages: z.record(StageId, StageState),
  models: ModelConfig,
  inputs: RunInputs,
  agentCalls: z.number().int().nonnegative(),
  /** Id of the server process that owns the run while it runs; a different id on load means no live process. */
  ownerId: z.string().nullable(),
  /** The user approved the parsed hackathon context (the Stage 1 gate). */
  contextConfirmed: z.boolean().default(false),
  /** The user asked for results from what was found so far: no more research, straight to the write-up. */
  finishEarly: z.boolean().default(false),
  /** Human-readable reason for the current status (failed, interrupted, zero results…). */
  message: z.string().nullable().default(null),
  /** Machine-readable reason, so the UI can show the right state. */
  reason: z.enum(['zero_results', 'weak_evidence', 'quota', 'auth', 'not_installed', 'stage_failed']).nullable().default(null),
})
export type RunMeta = z.infer<typeof RunMeta>

/* ------------------------------------------------------------------ events (spec §7) */

const base = { at: z.string() }

export const FinderEvent = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('run_started') }),
  z.object({ ...base, type: z.literal('stage_started'), stage: StageId }),
  z.object({ ...base, type: z.literal('stage_progress'), stage: StageId, done: z.number(), total: z.number(), label: z.string() }),
  z.object({ ...base, type: z.literal('agent_event'), stage: StageId, tool: z.string(), summary: z.string() }),
  z.object({ ...base, type: z.literal('evidence_found'), item: EvidenceItem }),
  z.object({ ...base, type: z.literal('candidate_found'), id: z.string(), title: z.string() }),
  z.object({ ...base, type: z.literal('stage_done'), stage: StageId, status: StageStatus }),
  z.object({ ...base, type: z.literal('gate_waiting'), gate: z.literal('context') }),
  z.object({ ...base, type: z.literal('run_done') }),
  z.object({ ...base, type: z.literal('run_failed'), message: z.string() }),
  z.object({ ...base, type: z.literal('run_cancelled') }),
  // Not in the spec's list: the user asked for results from what was found so far.
  z.object({ ...base, type: z.literal('run_finishing') }),
  // Not in the spec's list: recorded when a server restart finds a run with no live process.
  z.object({ ...base, type: z.literal('run_interrupted'), reason: z.string() }),
  // Not in the spec's list: one per agent call, for the cost/debug log (spec §10). Never contains the prompt.
  z.object({
    ...base,
    type: z.literal('agent_call'),
    stage: StageId.nullable(),
    tag: z.string(),
    model: z.string(),
    promptHash: z.string(),
    durationMs: z.number(),
    processes: z.number().int(), // spawns including retries and the repair call
    outcome: z.enum(['ok', 'repaired', 'failed', 'timeout', 'crash', 'quota', 'auth', 'cancelled', 'not_installed']),
    tools: z.array(z.string()), // e.g. ["WebSearch x4", "WebFetch x2"]
    sessionId: z.string().nullable(),
  }),
  z.object({ ...base, type: z.literal('error'), stage: StageId.nullable(), message: z.string(), recoverable: z.boolean() }),
])
export type FinderEvent = z.infer<typeof FinderEvent>
/** An event as the caller writes it; the log stamps `at`. */
export type FinderEventInput = FinderEvent extends infer E ? (E extends { at: string } ? Omit<E, 'at'> : never) : never

/* ------------------------------------------------------------------ handoff to Blueprint */

export const SelectedProblem = z.object({
  selectedAt: z.string(),
  runId: z.string(),
  candidate: ProblemCandidate,
  finalist: Finalist.nullable(),
  evidence: z.array(EvidenceItem),
  novelty: NoveltyCheck.nullable(),
  hackathon: HackathonContext,
  profile: UserProfile,
})
export type SelectedProblem = z.infer<typeof SelectedProblem>

/* ------------------------------------------------------------------ API requests */

export const CreateRunRequest = z
  .object({
    mode: FinderMode,
    depth: Depth,
    inputs: RunInputs,
    models: ModelConfig.partial().optional(),
  })
  .superRefine((req, ctx) => {
    const { inputs, mode } = req
    const has = (s: string | null) => !!s && s.trim().length > 0
    if (mode === 'theme' && !has(inputs.theme) && !inputs.hackathonUrl && !has(inputs.hackathonText))
      ctx.addIssue({ code: 'custom', path: ['inputs', 'theme'], message: 'Theme mode needs a theme, a hackathon URL or pasted text.' })
    if (mode === 'list' && !has(inputs.statementList))
      ctx.addIssue({ code: 'custom', path: ['inputs', 'statementList'], message: 'List mode needs the pasted problem statements.' })
    if (mode === 'own' && !has(inputs.profile.ownProblem))
      ctx.addIssue({ code: 'custom', path: ['inputs', 'profile', 'ownProblem'], message: 'Own mode needs your problem in a paragraph.' })
  })
export type CreateRunRequest = z.infer<typeof CreateRunRequest>

export const OpenProjectRequest = z.object({ path: z.string().min(1) })
export const ConfirmContextRequest = z.object({ hackathonContext: HackathonContext })
export const SelectRequest = z.object({
  candidateId: z.string().min(1),
  /** A revised version from the problem chat, based on candidateId. */
  proposalId: z.string().min(1).optional(),
})
