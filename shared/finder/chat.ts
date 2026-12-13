// Problem chat: a saved conversation with the agent about a finished Finder run.
// The agent answers in prose and may propose revised versions of the run's
// problems, which the user can choose like any finalist.
//
//   <project>/.hackmango/finder/runs/<runId>/chat.json

import { z } from 'zod'

/** A revised version of one of the run's candidates, as the agent writes it. */
export const ProblemRevision = z.object({
  baseCandidateId: z.string(), // the candidate it reworks; its evidence carries over
  title: z.string(), // <= 8 words
  oneLiner: z.string(), // <= 15 words
  summary: z.string(), // <= 2 sentences
  statement: z.string(),
  who: z.string(),
  currentWorkaround: z.string(),
  angleNote: z.string(),
  demoGoldenPath: z.string(),
  whatChanged: z.string(), // one sentence: how it differs from the original
})
export type ProblemRevision = z.infer<typeof ProblemRevision>

/** A saved revision, with an id the user can choose it by. */
export const ChatProposal = ProblemRevision.extend({ id: z.string() })
export type ChatProposal = z.infer<typeof ChatProposal>

/** The agent's whole answer to one message. */
export const ChatAgentReply = z.object({
  reply: z.string().min(1),
  proposals: z.array(ProblemRevision).max(3).default([]),
})
export type ChatAgentReply = z.infer<typeof ChatAgentReply>

export const ChatMessage = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  at: z.string(),
  proposals: z.array(ChatProposal).default([]),
})
export type ChatMessage = z.infer<typeof ChatMessage>

export const ChatState = z.object({
  /** thinking: the agent is answering the last user message. failed: it could not; retry sends it again. */
  status: z.enum(['idle', 'thinking', 'failed']),
  error: z.string().nullable(),
  messages: z.array(ChatMessage),
  /** What the agent is doing right now (searches, page reads). Cleared when it answers. */
  activity: z.array(z.object({ tool: z.string(), summary: z.string() })).default([]),
})
export type ChatState = z.infer<typeof ChatState>

export const emptyChat = (): ChatState => ({ status: 'idle', error: null, messages: [], activity: [] })

export const ChatSendRequest = z.object({ message: z.string().trim().min(1, 'Type a message first.').max(4000) })

/** Proposal ids look like P-1a2b3c, so they can never clash with run candidate ids (C-A-01, I-…). */
export const isProposalId = (id: string) => /^P-[0-9a-f]{6}$/.test(id)
