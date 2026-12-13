// Build: the coding agent works through the blueprint's tasks in order, one agent
// call per task. The state says where the build is; the event log is what the
// Build screen replays (what the agent said, the tools it ran, the files it wrote).

import { z } from 'zod'

export const BuildStatus = z.enum(['running', 'paused', 'failed', 'done'])
export type BuildStatus = z.infer<typeof BuildStatus>

export const BuildCheck = z.object({
  text: z.string(),
  /** null = the agent did not say whether it passed. */
  pass: z.boolean().nullable().default(null),
  note: z.string().default(''),
})
export type BuildCheck = z.infer<typeof BuildCheck>

/** What the agent must end each task with. */
export const BuildReport = z.object({
  status: z.enum(['done', 'blocked']),
  summary: z.string().min(1),
  checks: z.array(BuildCheck).default([]),
})
export type BuildReport = z.infer<typeof BuildReport>

export const BuildTaskState = z.object({
  status: z.enum(['pending', 'running', 'done', 'blocked', 'failed']),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  summary: z.string().nullable(),
  checks: z.array(BuildCheck).default([]),
})
export type BuildTaskState = z.infer<typeof BuildTaskState>

/** .hackmango/build/<problem>/state.json */
export const BuildState = z.object({
  /** New for every build from scratch; the event log belongs to it. */
  runId: z.string(),
  /** Which finished blueprint this build follows. A redrafted blueprint starts a new build. */
  planKey: z.string(),
  status: BuildStatus,
  tasks: z.record(z.string(), BuildTaskState),
  currentTask: z.string().nullable(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  /** Time spent in finished or stopped task attempts; the running attempt is added by the reader. */
  spentMs: z.number().min(0),
  agentCalls: z.number().int().min(0),
  message: z.string().nullable(),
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
  | { type: 'note'; text: string }
  | { type: 'status'; status: BuildStatus; message: string | null }
)
export type BuildEventInput = BuildEvent extends infer E ? (E extends { at: string } ? Omit<E, 'at'> : never) : never

/** GET /api/build?after=<n>&run=<runId> */
export type BuildResponse = {
  /** null: no finished blueprint, or no build started for it yet. */
  state: BuildState | null
  /** Events from `after` on (from 0 when `run` is not this build). */
  events: BuildEvent[]
  /** Pass as `after` next time. */
  next: number
}
