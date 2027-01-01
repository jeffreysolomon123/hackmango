// Problem chat behind the Finder results (replaces twists). One saved
// conversation per finished run, in <run>/chat.json. Each message is one
// structured agent call that sees the run's problems, the hackathon and the
// conversation so far; the agent answers in prose and may propose revised
// problems, which the user can then choose (see FinderService.select).
//
// Like Intake, the call runs in the background and the page polls, so a
// reload or a closed tab never loses an answer.

import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ChatAgentReply, ChatState, emptyChat, type ChatMessage, type ChatProposal } from '../../shared/finder/chat.ts'
import { FinalistsOutput, HackathonContext, NoveltyOutput, type RunMeta } from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { runDir, stageFile } from '../storage/runs.ts'
import { renderPrompt } from './prompts.ts'

/** Messages of history the agent sees. Older ones stay saved and visible, just not in the prompt. */
const HISTORY_IN_PROMPT = 16
const MAX_ACTIVITY = 12
const CHAT_TOOLS = ['WebSearch', 'WebFetch']

export const chatFile = (root: string, runId: string) => join(runDir(root, runId), 'chat.json')

const now = () => new Date().toISOString()
const newId = (prefix: string) => `${prefix}-${randomBytes(3).toString('hex')}`

/** A proposal saved in this run's chat, or null. */
export async function findProposal(root: string, runId: string, proposalId: string): Promise<ChatProposal | null> {
  const chat = await readJsonIfValid(chatFile(root, runId), ChatState)
  for (const m of chat?.messages ?? []) for (const p of m.proposals) if (p.id === proposalId) return p
  return null
}

function friendly(e: unknown): string {
  if (e instanceof StructuredOutputError) return 'Mango answered in a format that could not be read, even after a repair attempt. Try again.'
  if (e instanceof AgentCallError) {
    if (e.kind === 'quota') return 'Your agent hit its usage limit. Wait for it to reset, then try again.'
    if (e.kind === 'auth') return 'Your agent is not logged in. Log in (claude /login), then try again.'
    if (e.kind === 'not_installed') return 'No coding agent was found. Install Claude Code, then try again.'
    if (e.kind === 'timeout') return 'Mango took too long to answer, twice. Try again, or ask something narrower.'
    if (e.kind === 'cancelled') return 'Stopped.'
  }
  return e instanceof Error ? e.message : 'Something went wrong.'
}

/** The conversation as the agent sees it: text plus any proposals, compactly. */
const forPrompt = (messages: ChatMessage[]) =>
  messages.map((m) => ({
    role: m.role === 'user' ? 'team' : 'you',
    text: m.text,
    ...(m.proposals.length
      ? { proposals: m.proposals.map(({ id: _id, ...p }) => ({ baseCandidateId: p.baseCandidateId, title: p.title, statement: p.statement, angleNote: p.angleNote })) }
      : {}),
  }))

export class FinderChatService {
  private readonly active = new Map<string, { ctrl: AbortController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore

  constructor(deps: { runner: AgentRunner; config: ConfigStore }) {
    this.runner = deps.runner
    this.config = deps.config
  }

  private key = (root: string, runId: string) => `${root}\n${runId}`

  async settled(root: string, runId: string) {
    await this.active.get(this.key(root, runId))?.done
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  /** The saved chat. A "thinking" chat with no live call means the server stopped mid-answer. */
  async get(root: string, runId: string): Promise<ChatState> {
    const state = (await readJsonIfValid(chatFile(root, runId), ChatState)) ?? emptyChat()
    if (state.status === 'thinking' && !this.active.has(this.key(root, runId))) {
      state.status = 'failed'
      state.error = 'The server stopped before Mango answered. Try again.'
      state.activity = []
      await writeJsonAtomic(chatFile(root, runId), state, ChatState)
    }
    return state
  }

  async send(root: string, meta: RunMeta, message: string): Promise<ChatState> {
    if (meta.status !== 'done') throw new HttpError(409, 'conflict', 'The chat opens once the run has finished.')
    this.assertIdle(root, meta.id)
    const state = await this.get(root, meta.id)
    // A failed message that was never answered is replaced, not stacked.
    if (state.status === 'failed' && state.messages.at(-1)?.role === 'user') state.messages.pop()
    state.messages.push({ id: newId('m'), role: 'user', text: message.trim(), at: now(), proposals: [] })
    return this.launch(root, meta, state)
  }

  /** Asks again for the last unanswered message. */
  async retry(root: string, meta: RunMeta): Promise<ChatState> {
    this.assertIdle(root, meta.id)
    const state = await this.get(root, meta.id)
    if (state.status !== 'failed' || state.messages.at(-1)?.role !== 'user')
      throw new HttpError(409, 'conflict', 'There is no unanswered message to retry.')
    return this.launch(root, meta, state)
  }

  async cancel(root: string, runId: string): Promise<ChatState> {
    const live = this.active.get(this.key(root, runId))
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    return this.get(root, runId)
  }

  /** Starts a fresh conversation. Proposals already chosen stay valid: selected-problem.json holds a full copy. */
  async clear(root: string, runId: string): Promise<ChatState> {
    await this.cancel(root, runId)
    const state = emptyChat()
    await writeJsonAtomic(chatFile(root, runId), state, ChatState)
    return state
  }

  private assertIdle(root: string, runId: string) {
    if (this.active.has(this.key(root, runId))) throw new HttpError(409, 'conflict', 'Mango is still answering. Wait for it, or stop it.')
  }

  private async launch(root: string, meta: RunMeta, state: ChatState): Promise<ChatState> {
    state.status = 'thinking'
    state.error = null
    state.activity = []
    await writeJsonAtomic(chatFile(root, meta.id), state, ChatState)
    const key = this.key(root, meta.id)
    const ctrl = new AbortController()
    const done = this.execute(root, meta, structuredClone(state), ctrl).finally(() => this.active.delete(key))
    this.active.set(key, { ctrl, done })
    return state
  }

  private async buildPrompt(root: string, meta: RunMeta, state: ChatState) {
    const ctx = await readJsonIfValid(stageFile(root, meta.id, 'context'), HackathonContext)
    const nov = await readJsonIfValid(stageFile(root, meta.id, 'novelty'), NoveltyOutput)
    const fin = await readJsonIfValid(stageFile(root, meta.id, 'finalize'), FinalistsOutput)
    if (!ctx || !nov || !fin) throw new Error("This run's results could not be read, so Mango has nothing to talk about.")
    const crowd = new Map(nov.checks.map((c) => [c.candidateId, c.crowdedness]))
    const latest = state.messages.at(-1)!
    const history = state.messages.slice(0, -1).slice(-HISTORY_IN_PROMPT)
    const { profile } = meta.inputs
    const prompt = renderPrompt('chat', {
      context: ctx,
      profile: { teamSize: profile.teamSize, hoursAvailable: profile.hoursAvailable, skills: profile.skills, interests: profile.interests, insiderAccess: profile.insiderAccess },
      teamSize: profile.teamSize,
      hoursAvailable: profile.hoursAvailable,
      finalists: fin.finalists.map((f) => ({
        candidateId: f.candidateId,
        rank: f.rank,
        recommended: f.recommended,
        oneLiner: f.oneLiner,
        who: f.who,
        whyUnsolved: f.whyUnsolved,
        crowdedness: crowd.get(f.candidateId) ?? null, // null: finished early, never checked
        hoursNeeded: f.feasibility.hoursNeeded || null,
        demoGoldenPath: f.demoGoldenPath,
        risks: f.risks,
        noveltyNote: f.noveltyNote,
      })),
      candidates: nov.candidates.map((c) => ({
        id: c.id,
        title: c.title,
        statement: c.statement,
        who: c.who,
        currentWorkaround: c.currentWorkaround,
        angleNote: c.angleNote,
        crowdedness: crowd.get(c.id) ?? null,
      })),
      conversation: history.length ? forPrompt(history) : '(this is the first message)',
      message: latest.text,
    })
    return { prompt, candidateIds: new Set(nov.candidates.map((c) => c.id)) }
  }

  private async execute(root: string, meta: RunMeta, state: ChatState, ctrl: AbortController) {
    const file = chatFile(root, meta.id)
    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => writeJsonAtomic(file, snap, ChatState)).catch(() => {})
      return saving
    }
    try {
      const config = await this.config.read()
      const { prompt, candidateIds } = await this.buildPrompt(root, meta, state)
      const r = await runStructured({
        runner: this.runner,
        schema: ChatAgentReply,
        prompt,
        tag: 'chat',
        cwd: root,
        model: config.models.standard,
        allowedTools: CHAT_TOOLS,
        timeoutMs: config.agentTimeoutMs,
        signal: ctrl.signal,
        onEvent: (e) => {
          if (e.type !== 'tool_use') return
          state.activity = [...state.activity, { tool: e.tool, summary: e.summary.slice(0, 200) }].slice(-MAX_ACTIVITY)
          void save()
        },
      })
      // A proposal must rework a real candidate, or it has no evidence behind it.
      const proposals = r.data.proposals.filter((p) => candidateIds.has(p.baseCandidateId)).map((p) => ({ ...p, id: newId('P') }))
      state.messages.push({ id: newId('m'), role: 'assistant', text: r.data.reply.trim(), at: now(), proposals })
      state.status = 'idle'
      state.error = null
    } catch (e) {
      if (e instanceof StructuredOutputError) await writeFile(join(runDir(root, meta.id), 'chat.raw.txt'), e.raw, 'utf8').catch(() => {})
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      state.status = 'failed'
      state.error = cancelled ? 'Stopped before Mango answered.' : friendly(e)
    }
    state.activity = []
    await save()
  }
}
