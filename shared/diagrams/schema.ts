// Architecture diagram data model. The agent (or the user) produces a DiagramSpec;
// hackmate lays it out and draws it. Spec: docs/hackmate-diagrams-spec.md §3.

import { z } from 'zod'

/** "lucide:rocket" | "brand:docker". Unknown values are resolved (or dropped) by resolveIcon. */
export const IconRef = z.string().max(64)
export type IconRef = z.infer<typeof IconRef>

export const NodeKind = z.enum(['step', 'service', 'datastore', 'external', 'user', 'queue'])
export type NodeKind = z.infer<typeof NodeKind>

export const Grounding = z.enum(['verified', 'inferred', 'planned'])
export type Grounding = z.infer<typeof Grounding>

export const Evidence = z.object({ path: z.string().min(1).max(260), lines: z.string().max(32).optional() })
export type Evidence = z.infer<typeof Evidence>

export const DiagramNode = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'ids use lowercase letters, digits and hyphens'),
  kind: NodeKind,
  icon: IconRef.optional(),
  title: z.string().min(1).max(24),
  subtitle: z.string().max(48).optional(),
  evidence: z.array(Evidence).max(3).default([]),
  /** Set by the server, never trusted from the agent. */
  grounding: Grounding.optional(),
  /** "system" template only: group id. */
  group: z.string().optional(),
})
export type DiagramNode = z.infer<typeof DiagramNode>

export const DiagramLink = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string().max(18).optional(),
  style: z.enum(['solid', 'dashed']).default('solid'),
  bidirectional: z.boolean().default(false),
  /** pipeline: "loop" draws a dashed return path beneath the row. */
  route: z.enum(['direct', 'loop']).default('direct'),
})
export type DiagramLink = z.infer<typeof DiagramLink>

export const Callout = z.object({ onNode: z.string(), icon: IconRef.optional(), text: z.string().min(1).max(40) })
export type Callout = z.infer<typeof Callout>

export const Chip = z.object({ label: z.string().min(1).max(16), icon: IconRef.optional() })
export type Chip = z.infer<typeof Chip>

export const ChipSet = z.object({ underNode: z.string(), items: z.array(Chip).min(1).max(4) })
export type ChipSet = z.infer<typeof ChipSet>

export const Group = z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1).max(24) })
export type Group = z.infer<typeof Group>

export const DiagramTheme = z.enum(['light', 'dark'])
export type DiagramTheme = z.infer<typeof DiagramTheme>

export const DiagramOptions = z.object({
  numbered: z.boolean().default(true),
  theme: DiagramTheme.default('light'),
  direction: z.enum(['LR', 'TB']).default('LR'),
})
export type DiagramOptions = z.infer<typeof DiagramOptions>

export const DiagramSpec = z.object({
  version: z.literal(1),
  template: z.enum(['pipeline', 'system']),
  title: z.string().min(1).max(60),
  subtitle: z.string().max(100).optional(),
  nodes: z.array(DiagramNode).min(2).max(14),
  links: z.array(DiagramLink),
  callouts: z.array(Callout).max(3).default([]),
  chips: z.array(ChipSet).default([]),
  groups: z.array(Group).default([]),
  highlight: z.string().optional(),
  // prefault, not default: zod 4's default() skips the inner defaults.
  options: DiagramOptions.prefault({}),
})
export type DiagramSpec = z.infer<typeof DiagramSpec>
/** What a producer writes before defaults are applied. */
export type DiagramSpecInput = z.input<typeof DiagramSpec>
