// Deck chat: the floating chat on the Demo & Deck editor. One saved conversation per
// deck, in <deck>/chat.json. The agent sees the deck as it is now (words and
// structure), the strategy and the problem, and may edit it. The editor
// applies the edit to the deck it holds and saves it; the server only records that.

import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DeckChatReply, DeckChatState, emptyDeckChat, type DeckChatMessage } from '../../shared/deck/chat.ts'
import { deckForPrompt } from '../../shared/deck/edit.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import { friendly, promptVars } from '../blueprint/service.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { deckChatPrompt } from './prompt.ts'
import type { DeckService } from './service.ts'

const HISTORY_IN_PROMPT = 12
const MAX_ACTIVITY = 12

const now = () => new Date().toISOString()
const newId = (prefix: string) => `${prefix}-${randomBytes(3).toString('hex')}`
const json = (v: unknown) => JSON.stringify(v, null, 2)

const forPrompt = (messages: DeckChatMessage[]) =>
  messages.map((m) => ({
    role: m.role === 'user' ? 'team' : 'you',
    text: m.text,
    ...(m.edit ? { edit: { summary: m.edit.summary, status: m.edit.appliedAt ? 'in the deck' : 'undone or not applied' } } : {}),
  }))

export class DeckChatService {
  private readonly active = new Map<string, { ctrl: AbortController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly deck: DeckService

  constructor(deps: { runner: AgentRunner; config: ConfigStore; deck: DeckService }) {
    this.runner = deps.runner
    this.config = deps.config
    this.deck = deps.deck
  }

  async settled(root: string) {
    await Promise.allSettled([...this.active.entries()].filter(([k]) => k.startsWith(`${root}\n`)).map(([, a]) => a.done))
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  private async where(root: string) {
    const c = await this.deck.chatContext(root)
    return { c, key: `${root}\n${c.slot}`, file: join(c.dir, 'chat.json') }
  }

  private async read(file: string, key: string): Promise<DeckChatState> {
    const state = (await readJsonIfValid(file, DeckChatState)) ?? emptyDeckChat()
    if (state.status === 'thinking' && !this.active.has(key)) {
      state.status = 'failed'
      state.error = 'The server stopped before Mango answered. Try again.'
      state.activity = []
      await writeJsonAtomic(file, state, DeckChatState)
    }
    return state
  }

  async get(root: string): Promise<DeckChatState> {
    const { key, file } = await this.where(root)
    return this.read(file, key)
  }

  async send(root: string, message: string, slideId: string | null = null): Promise<DeckChatState> {
    const w = await this.where(root)
    this.assertIdle(w.key)
    const state = await this.read(w.file, w.key)
    if (state.status === 'failed' && state.messages.at(-1)?.role === 'user') state.messages.pop()
    state.messages.push({ id: newId('m'), role: 'user', text: message.trim(), at: now(), slideId, edit: null })
    return this.launch(root, w, state)
  }

  async retry(root: string): Promise<DeckChatState> {
    const w = await this.where(root)
    this.assertIdle(w.key)
    const state = await this.read(w.file, w.key)
    if (state.status !== 'failed' || state.messages.at(-1)?.role !== 'user') throw new HttpError(409, 'conflict', 'There is no unanswered message to retry.')
    return this.launch(root, w, state)
  }

  async cancel(root: string): Promise<DeckChatState> {
    const w = await this.where(root)
    const live = this.active.get(w.key)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    return this.read(w.file, w.key)
  }

  async clear(root: string): Promise<DeckChatState> {
    await this.cancel(root)
    const { file } = await this.where(root)
    const state = emptyDeckChat()
    await writeJsonAtomic(file, state, DeckChatState)
    return state
  }

  /** Records that the editor applied (or undid) an edit. */
  async mark(root: string, editId: string, applied: boolean): Promise<DeckChatState> {
    const w = await this.where(root)
    const state = await this.read(w.file, w.key)
    const edit = state.messages.find((m) => m.edit?.id === editId)?.edit
    if (!edit) throw new HttpError(404, 'not_found', 'That suggestion is no longer in the chat.')
    edit.appliedAt = applied ? now() : null
    await writeJsonAtomic(w.file, state, DeckChatState)
    return state
  }

  private assertIdle(key: string) {
    if (this.active.has(key)) throw new HttpError(409, 'conflict', 'Mango is still answering. Wait for it, or stop it.')
  }

  private async launch(root: string, w: Awaited<ReturnType<DeckChatService['where']>>, state: DeckChatState): Promise<DeckChatState> {
    state.status = 'thinking'
    state.error = null
    state.activity = []
    await writeJsonAtomic(w.file, state, DeckChatState)
    const ctrl = new AbortController()
    const done = this.execute(root, w.file, structuredClone(state), ctrl).finally(() => this.active.delete(w.key))
    this.active.set(w.key, { ctrl, done })
    return state
  }

  private async execute(root: string, file: string, state: DeckChatState, ctrl: AbortController) {
    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => writeJsonAtomic(file, snap, DeckChatState)).catch(() => {})
      return saving
    }
    try {
      const config = await this.config.read()
      // Read the deck at answer time: the editor saved the team's latest edits before sending.
      const c = await this.deck.chatContext(root)
      const vars = promptVars(c.sel)
      const history = state.messages.slice(0, -1).slice(-HISTORY_IN_PROMPT)
      const r = await runStructured({
        runner: this.runner,
        schema: DeckChatReply,
        prompt: deckChatPrompt({
          problem: vars.problem,
          hackathon: vars.hackathon,
          evidence: vars.evidence,
          strategy: json(c.strategy),
          deck: json(deckForPrompt(c.deck)),
          conversation: history.length ? json(forPrompt(history)) : '(this is the first message)',
          message: state.messages.at(-1)!.text,
          openSlide: c.deck.slides.find((s) => s.id === state.messages.at(-1)!.slideId)?.id ?? null,
        }),
        tag: 'deck:chat',
        cwd: root,
        model: config.models.strong,
        allowedTools: ['WebSearch', 'WebFetch'],
        timeoutMs: config.agentTimeoutMs,
        signal: ctrl.signal,
        onEvent: (e) => {
          if (e.type !== 'tool_use') return
          state.activity = [...state.activity, { tool: e.tool, summary: e.summary.slice(0, 200) }].slice(-MAX_ACTIVITY)
          void save()
        },
      })
      const d = r.data.edit
      state.messages.push({ id: newId('m'), role: 'assistant', text: r.data.reply.trim(), at: now(), slideId: null, edit: d ? { ...d, id: newId('E'), appliedAt: null } : null })
      state.status = 'idle'
      state.error = null
    } catch (e) {
      if (e instanceof StructuredOutputError) await writeFile(join(file, '..', 'chat.raw.txt'), e.raw, 'utf8').catch(() => {})
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      state.status = 'failed'
      state.error = cancelled ? 'Stopped before Mango answered.' : e instanceof HttpError ? e.message : friendly(e)
    }
    state.activity = []
    await save()
  }
}
