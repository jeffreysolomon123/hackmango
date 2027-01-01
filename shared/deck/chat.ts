// Deck chat: a saved conversation with the agent about the deck, in
// <project>/.hackmango/deck/<problem>/chat.json. The agent answers and may edit the
// deck; the editor applies the edit to the deck it holds (so Ctrl+Z undoes it too) and
// tells the server, which only records that it was applied.

import { z } from 'zod'
import { DeckEditDraft } from './edit.ts'

export const DeckChatReply = z.object({
  reply: z.string().min(1),
  edit: DeckEditDraft.nullable().default(null),
})
export type DeckChatReply = z.infer<typeof DeckChatReply>

export const DeckEdit = DeckEditDraft.extend({ id: z.string(), appliedAt: z.string().nullable().default(null) })
export type DeckEdit = z.infer<typeof DeckEdit>

export const DeckChatMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string(),
  /** The slide open in the editor when the message was sent: what "this slide" means. */
  slideId: z.string().nullable().default(null),
  edit: DeckEdit.nullable().default(null),
})
export type DeckChatMessage = z.infer<typeof DeckChatMessage>

export const DeckChatState = z.object({
  status: z.enum(['idle', 'thinking', 'failed']),
  error: z.string().nullable(),
  messages: z.array(DeckChatMessage),
  activity: z.array(z.object({ tool: z.string(), summary: z.string() })).default([]),
})
export type DeckChatState = z.infer<typeof DeckChatState>

export const emptyDeckChat = (): DeckChatState => ({ status: 'idle', error: null, messages: [], activity: [] })

export const DeckChatSendRequest = z.object({
  message: z.string().trim().min(1, 'Type a message first.').max(4000),
  slideId: z.string().max(80).nullable().default(null),
})
export const DeckEditMarkRequest = z.object({ editId: z.string().min(1).max(40), applied: z.boolean() })
