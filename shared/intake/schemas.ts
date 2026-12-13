// Intake: the hackathon page the agent reads, and the job that reads it.

import { z } from 'zod'
import type { HackathonContext } from '../finder/schemas.ts'

export const IntakeSource = z
  .object({
    url: z.string().trim().url('That is not a valid web address.').nullable().default(null),
    text: z.string().trim().max(200_000).nullable().default(null),
  })
  .refine((s) => !!(s.url || s.text), 'Give a link or paste the page text.')
export type IntakeSource = z.infer<typeof IntakeSource>

export const IntakeState = z.object({
  status: z.enum(['running', 'done', 'failed', 'cancelled', 'interrupted']),
  source: z.object({ url: z.string().nullable(), text: z.string().nullable() }),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  message: z.string().nullable(),
  activity: z.array(z.object({ at: z.string(), tool: z.string(), summary: z.string() })).default([]),
})
export type IntakeState = z.infer<typeof IntakeState>

/** GET /api/intake */
export type IntakeResponse = {
  state: IntakeState | null
  /** The agent's latest result, before the user confirmed it. */
  parsed: HackathonContext | null
  /** The confirmed details (.hackmango/hackathon.json). */
  confirmed: HackathonContext | null
}
