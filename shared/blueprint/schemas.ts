// Blueprint: analysis, strategy and build plan for the problem chosen in the Finder.
// Two agent steps (strategy, then plan) produce structured JSON. The UI draws it;
// the server also renders it as BLUEPRINT.md, the brief the coding agent builds from.

import { z } from 'zod'
import { checkRules } from '../diagrams/validate.ts'
import { DiagramSpec } from '../diagrams/schema.ts'

export const BlueprintStepId = z.enum(['strategy', 'plan'])
export type BlueprintStepId = z.infer<typeof BlueprintStepId>
export const BLUEPRINT_STEPS: { id: BlueprintStepId; label: string; detail: string }[] = [
  { id: 'strategy', label: 'Strategy', detail: 'Angle, scope, judging plan, risks' },
  { id: 'plan', label: 'Build plan', detail: 'Stack, architecture, milestones and tasks for the coding agent' },
]

const Severity = z.enum(['low', 'medium', 'high'])
const Priority = z.enum(['must', 'should', 'cut'])

/* ------------------------------------------------------------------ step 1: strategy */

export const BlueprintStrategy = z.object({
  productName: z.string().min(1).max(40),
  pitch: z.string().min(1), // one sentence a judge repeats to the next judge
  coreInsight: z.string().min(1), // why this angle works where the default does not
  targetUser: z.object({ who: z.string(), moment: z.string() }), // the person, and the moment they reach for it
  winningAngle: z.string().min(1),
  judgingPlan: z.array(z.object({ criterion: z.string(), weight: z.number().nullable(), howWeScore: z.string() })).min(1),
  features: z
    .array(z.object({ name: z.string(), why: z.string(), priority: Priority, hours: z.number().min(0) }))
    .min(3),
  risks: z.array(z.object({ risk: z.string(), severity: Severity, mitigation: z.string() })).min(1),
  sponsorUse: z.array(z.object({ sponsor: z.string(), how: z.string() })).default([]),
})
export type BlueprintStrategy = z.infer<typeof BlueprintStrategy>

/* ------------------------------------------------------------------ step 2: build plan */

export const PlanTask = z.object({
  id: z.string().regex(/^T\d+$/, 'task ids look like T1, T2…'),
  title: z.string().min(1),
  detail: z.string().min(1), // what to build, precisely enough for a coding agent
  files: z.array(z.string()).default([]),
  acceptance: z.array(z.string()).min(1), // checks that prove it is done
  hours: z.number().min(0),
  dependsOn: z.array(z.string()).default([]),
})
export type PlanTask = z.infer<typeof PlanTask>

export const Milestone = z.object({
  id: z.string().regex(/^M\d+$/, 'milestone ids look like M1, M2…'),
  name: z.string().min(1),
  goal: z.string().min(1),
  demoable: z.string().min(1), // what works at the end of this milestone
  tasks: z.array(PlanTask).min(1),
})
export type Milestone = z.infer<typeof Milestone>

/** The architecture diagram must also pass the diagram rules (no orphans, known ids…), so the repair prompt can fix it. */
const ArchitectureDiagram = DiagramSpec.superRefine((spec, ctx) => {
  for (const issue of checkRules(spec)) ctx.addIssue({ code: 'custom', path: issue.path.split('.'), message: issue.message })
})

export const BlueprintPlan = z.object({
  stack: z
    .array(
      z.object({
        layer: z.enum(['frontend', 'backend', 'data', 'ai', 'infra', 'other']),
        choice: z.string().min(1),
        /** What it is for, in a few words ("user interface", "stores matches"). Older plans lack it. */
        purpose: z.string().nullable().default(null),
        why: z.string().min(1),
        sponsor: z.string().nullable().default(null),
      }),
    )
    .min(1),
  architecture: ArchitectureDiagram,
  dataModel: z.array(z.object({ entity: z.string(), fields: z.array(z.string()).min(1), notes: z.string().nullable().default(null) })).default([]),
  milestones: z.array(Milestone).min(2),
  fileTree: z.array(z.string()).min(1),
  setup: z.array(z.string()).min(1), // commands / steps to get a dev environment running
  agentRules: z.array(z.string()).min(1), // conventions and hard rules for the coding agent
  openQuestions: z.array(z.string()).default([]),
})
export type BlueprintPlan = z.infer<typeof BlueprintPlan>

/* ------------------------------------------------------------------ state on disk */

export const BlueprintStatus = z.enum(['idle', 'running', 'done', 'failed', 'cancelled', 'interrupted'])
export type BlueprintStatus = z.infer<typeof BlueprintStatus>

export const BlueprintStepState = z.object({
  status: z.enum(['pending', 'running', 'done', 'failed']),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
})
export type BlueprintStepState = z.infer<typeof BlueprintStepState>

export const BlueprintActivity = z.object({ at: z.string(), step: BlueprintStepId, tool: z.string(), summary: z.string() })
export type BlueprintActivity = z.infer<typeof BlueprintActivity>

/** .hackmango/blueprint/state.json */
export const BlueprintState = z.object({
  /** Which selection this blueprint belongs to: selectedAt + candidate id. A new choice in the Finder makes it stale. */
  problemKey: z.string(),
  status: BlueprintStatus,
  steps: z.record(BlueprintStepId, BlueprintStepState),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  agentCalls: z.number().int().min(0),
  message: z.string().nullable(),
  ownerId: z.string().nullable(),
  activity: z.array(BlueprintActivity).default([]),
  /**
   * Bumped by every change after drafting (an edit from the chat, an undo) and by a redraft.
   * Edits leave `finishedAt` alone, so the build keeps its progress; the deck watches this to know it is out of date.
   */
  revision: z.number().int().min(0).default(0),
  editedAt: z.string().nullable().default(null),
})
export type BlueprintState = z.infer<typeof BlueprintState>

/** GET /api/blueprint */
export type BlueprintResponse = {
  state: BlueprintState | null
  /** True when the saved blueprint was made for a different problem than the one selected now. */
  stale: boolean
  strategy: BlueprintStrategy | null
  plan: BlueprintPlan | null
  /** Absolute path of the agent-facing brief, once written. */
  briefPath: string | null
}

export const problemKeyOf = (p: { selectedAt: string; candidate: { id: string } }) => `${p.selectedAt}#${p.candidate.id}`
