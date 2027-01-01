// Build: the coding agent works through the blueprint's tasks in order, one agent
// call per task. The state says where the build is; the event log is what the
// Build screen replays (what the agent said, the tools it ran, the files it wrote).

import { z } from 'zod'

/** `review`: stopped after a finished milestone, waiting for the user to look and continue. */
export const BuildStatus = z.enum(['running', 'paused', 'review', 'failed', 'done'])
export type BuildStatus = z.infer<typeof BuildStatus>

export const BuildCheck = z.object({
  text: z.string(),
  /** null = the agent did not say whether it passed. */
  pass: z.boolean().nullable().default(null),
  note: z.string().default(''),
})
export type BuildCheck = z.infer<typeof BuildCheck>

const isLocalUrl = (s: string) => {
  try {
    const u = new URL(s)
    return /^https?:$/.test(u.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
  } catch {
    return false
  }
}

/** How the user can try the project as it is now. */
export const TryIt = z.object({
  /** One command, run in the project folder, that starts the app. */
  command: z.string().trim().min(1).max(500).nullable().default(null),
  /** Where the app answers once started (this computer only). */
  url: z.string().refine(isLocalUrl, 'must be a localhost address').nullable().default(null),
  /** What to do in the app, in plain words. */
  steps: z.array(z.string()).default([]),
})
export type TryIt = z.infer<typeof TryIt>

/** The app started from the review ("Start the app"). `failed` also covers an app that stopped by itself. */
export type Preview = { status: 'starting' | 'ready' | 'failed'; url: string; output: string }

/** What the agent must end each task with. */
export const BuildReport = z.object({
  status: z.enum(['done', 'blocked']),
  summary: z.string().min(1),
  /** The same for the user: what the product can do now, without technical words. */
  userSummary: z.string().catch(''),
  /** null: nothing to try yet. A malformed one is dropped rather than losing the report. */
  tryIt: TryIt.nullable().catch(null),
  checks: z.array(BuildCheck).default([]),
})
export type BuildReport = z.infer<typeof BuildReport>

export const BuildTaskState = z.object({
  status: z.enum(['pending', 'running', 'done', 'blocked', 'failed']),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  summary: z.string().nullable(),
  userSummary: z.string().nullable().default(null),
  checks: z.array(BuildCheck).default([]),
})
export type BuildTaskState = z.infer<typeof BuildTaskState>

/** A model alias or full id, passed to the agent CLI as --model (so it can't start with a dash). */
export const BuildModel = z.string().max(80).regex(/^\w[\w.:-]*$/, 'That is not a valid model name.')

/** Something the user asked to change or fix: one agent call of its own. */
export const BuildChange = z.object({
  id: z.string(),
  at: z.string(),
  text: z.string(),
  status: z.enum(['pending', 'running', 'done', 'failed']),
  /** What was done, or why it was not. */
  summary: z.string().nullable().default(null),
})
export type BuildChange = z.infer<typeof BuildChange>

/** .hackmango/build/<problem>/state.json */
export const BuildState = z.object({
  /** New for every build from scratch; the event log belongs to it. */
  runId: z.string(),
  /** Which finished blueprint this build follows. A redrafted blueprint starts a new build. */
  planKey: z.string(),
  status: BuildStatus,
  /** The model picked at the last start or resume; null = the configured standard model. */
  model: BuildModel.nullable().default(null),
  /** Stop for a review after each milestone. */
  stops: z.boolean().default(true),
  /** The milestone under review; stays set while a change is made during the review. */
  reviewing: z.string().nullable().default(null),
  /** The latest way to try the project. */
  tryIt: TryIt.nullable().default(null),
  tasks: z.record(z.string(), BuildTaskState),
  currentTask: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  /** Time spent in finished or stopped task attempts; the running attempt is added by the reader. */
  spentMs: z.number().min(0),
  agentCalls: z.number().int().min(0),
  message: z.string().nullable(),
  changes: z.array(BuildChange).default([]),
  /** Notes from the user, given to the agent with every task from then on. */
  notes: z.array(z.object({ at: z.string(), text: z.string() })).default([]),
})
export type BuildState = z.infer<typeof BuildState>

export type BuildEvent = { at: string } & (
  | { type: 'task_start'; task: string }
  | { type: 'say'; text: string }
  | { type: 'tool'; id: string; tool: string; target: string; meta: string }
  | { type: 'tool_done'; id: string; error: boolean; output: string }
  /** A file after the agent wrote or edited it (path relative to the project). */
  | { type: 'file'; path: string; content: string; truncated: boolean; created: boolean }
  | { type: 'task_end'; task: string; status: 'done' | 'blocked' | 'failed'; summary: string; checks: BuildCheck[] }
  | { type: 'change_start'; id: string; text: string }
  | { type: 'change_end'; id: string; status: 'done' | 'failed'; summary: string; checks: BuildCheck[] }
  | { type: 'note'; text: string }
  /** A message from the user, and its answer. `change`: what was passed to the coding agent, if anything. */
  | { type: 'ask'; id: string; text: string }
  | { type: 'reply'; id: string; text: string; change: string | null }
  | { type: 'status'; status: BuildStatus; message: string | null }
)
export type BuildEventInput = BuildEvent extends infer E ? (E extends { at: string } ? Omit<E, 'at'> : never) : never

/** The answer to a message typed during a build. */
export const AskReply = z.object({ reply: z.string().trim().min(1), change: z.string().trim().min(1).nullable().default(null) })
export type AskReply = z.infer<typeof AskReply>

/** GET /api/build?after=<n>&run=<runId> */
export type BuildResponse = {
  /** null: no finished blueprint, or no build started for it yet. */
  state: BuildState | null
  /** The model a build uses when none is picked (config.models.standard). */
  defaultModel: string
  /** Ids of the messages being answered right now. */
  answering: string[]
  /** Events from `after` on (from 0 when `run` is not this build). */
  events: BuildEvent[]
  /** Pass as `after` next time. */
  next: number
}
