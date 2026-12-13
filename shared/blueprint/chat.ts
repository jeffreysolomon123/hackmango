// Blueprint chat: a saved conversation with the agent about the finished blueprint.
// The agent answers questions and, when the team asks for a change, proposes an
// edit: a full revised strategy and/or plan. Nothing changes until the team
// applies it; an applied edit can be undone while it is still the latest change.
//
//   <project>/.hackmango/blueprint/problems/<slot>/chat.json

import { z } from 'zod'
import { BlueprintPlan, BlueprintStrategy } from './schemas.ts'

/** The agent's proposed change, as it writes it. Only the parts it changes are filled. */
export const BlueprintEditDraft = z
  .object({
    summary: z.string().min(1), // one line: what this edit does
    changes: z.array(z.string().min(1)).min(1).max(12), // the concrete changes, one per line
    strategy: BlueprintStrategy.nullable().default(null),
    plan: BlueprintPlan.nullable().default(null),
  })
  .refine((e) => e.strategy || e.plan, { message: 'an edit must include a revised `strategy`, `plan`, or both' })
export type BlueprintEditDraft = z.infer<typeof BlueprintEditDraft>

/** The agent's whole answer to one message. */
export const BlueprintChatReply = z.object({
  reply: z.string().min(1),
  edit: BlueprintEditDraft.nullable().default(null),
})
export type BlueprintChatReply = z.infer<typeof BlueprintChatReply>

/** A saved edit. `baseRevision` is the blueprint revision it was written against. */
export const BlueprintEdit = z.object({
  id: z.string(),
  summary: z.string(),
  changes: z.array(z.string()),
  strategy: BlueprintStrategy.nullable(),
  plan: BlueprintPlan.nullable(),
  baseRevision: z.number().int().min(0),
  appliedAt: z.string().nullable().default(null),
  /** The revision the blueprint got when this edit was applied; undo needs it to still be current. */
  appliedRevision: z.number().int().nullable().default(null),
  undoneAt: z.string().nullable().default(null),
})
export type BlueprintEdit = z.infer<typeof BlueprintEdit>

export const BlueprintChatMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string(),
  edit: BlueprintEdit.nullable().default(null),
})
export type BlueprintChatMessage = z.infer<typeof BlueprintChatMessage>

export const BlueprintChatState = z.object({
  /** thinking: the agent is answering the last user message. failed: it could not; retry sends it again. */
  status: z.enum(['idle', 'thinking', 'failed']),
  error: z.string().nullable(),
  messages: z.array(BlueprintChatMessage),
  activity: z.array(z.object({ tool: z.string(), summary: z.string() })).default([]),
})
export type BlueprintChatState = z.infer<typeof BlueprintChatState>

export const emptyBlueprintChat = (): BlueprintChatState => ({ status: 'idle', error: null, messages: [], activity: [] })

export const BlueprintChatSendRequest = z.object({ message: z.string().trim().min(1, 'Type a message first.').max(4000) })
export const BlueprintEditRequest = z.object({ editId: z.string().min(1).max(40) })

/** GET /api/blueprint/chat and every chat action. `revision` is the blueprint's current one. */
export type BlueprintChatResponse = { chat: BlueprintChatState; revision: number }
