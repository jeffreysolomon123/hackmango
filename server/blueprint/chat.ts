// Blueprint chat: the "Discuss" bubble on the Blueprint screen. One saved
// conversation per blueprint, in <slot>/chat.json. Each message is one structured
// agent call that sees the problem, the current blueprint and the conversation.
// The agent answers in prose and may propose an edit (a revised strategy and/or
// plan); the team applies it, which rewrites the blueprint files and BLUEPRINT.md
// so Build and the Deck pick it up. The last applied edit can be undone.
//
// Like the Finder chat, the call runs in the background and the page polls.

import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  BlueprintChatReply,
  BlueprintChatState,
  emptyBlueprintChat,
  type BlueprintChatMessage,
  type BlueprintChatResponse,
} from '../../shared/blueprint/chat.ts'
import { BlueprintPlan, BlueprintStrategy } from '../../shared/blueprint/schemas.ts'
import { SelectedProblem } from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { blueprintSlot, friendly, prompt, promptVars, selectedFile, slotDir, type BlueprintService } from './service.ts'

const HISTORY_IN_PROMPT = 12
const MAX_ACTIVITY = 12
const CHAT_TOOLS = ['WebSearch', 'WebFetch']

/** What an applied edit replaced, kept so it can be undone. */
const Snapshot = z.object({ strategy: BlueprintStrategy, plan: BlueprintPlan })

const now = () => new Date().toISOString()
const newId = (prefix: string) => `${prefix}-${randomBytes(3).toString('hex')}`
const json = (v: unknown) => JSON.stringify(v, null, 2)

/** The conversation as the agent sees it. Edits are summarised: the current blueprint is in the prompt in full. */
const forPrompt = (messages: BlueprintChatMessage[]) =>
  messages.map((m) => ({
    role: m.role === 'user' ? 'team' : 'you',
    text: m.text,
    ...(m.edit
      ? { proposedEdit: { summary: m.edit.summary, changes: m.edit.changes, status: m.edit.undoneAt ? 'applied, then undone' : m.edit.appliedAt ? 'applied' : 'not applied' } }
      : {}),
  }))

type Ctx = { root: string; sel: SelectedProblem; slot: string; dir: string }

export class BlueprintChatService {
  private readonly active = new Map<string, { ctrl: AbortController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly blueprint: BlueprintService

  constructor(deps: { runner: AgentRunner; config: ConfigStore; blueprint: BlueprintService }) {
    this.runner = deps.runner
    this.config = deps.config
    this.blueprint = deps.blueprint
  }

  private key = (c: Ctx) => `${c.root}\n${c.slot}`
  private file = (c: Ctx) => join(c.dir, 'chat.json')
  private snapshotFile = (c: Ctx, editId: string) => join(c.dir, 'history', `${editId}.before.json`)

  async settled(root: string) {
    await Promise.allSettled([...this.active.entries()].filter(([k]) => k.startsWith(`${root}\n`)).map(([, a]) => a.done))
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  private async ctx(root: string): Promise<Ctx> {
    const sel = await readJsonIfValid(selectedFile(root), SelectedProblem)
    if (!sel) throw new HttpError(409, 'conflict', 'Choose a problem in the Finder first.')
    const slot = blueprintSlot(sel)
    return { root, sel, slot, dir: slotDir(root, slot) }
  }

  /** The finished blueprint, or a 409: the chat is about a blueprint that exists. */
  private async finished(root: string) {
    const bp = await this.blueprint.get(root)
    if (bp.state?.status !== 'done' || !bp.strategy || !bp.plan) throw new HttpError(409, 'conflict', 'Finish the blueprint before discussing it.')
    return { revision: bp.state.revision, strategy: bp.strategy, plan: bp.plan }
  }

  private async revision(root: string) {
    return (await this.blueprint.get(root)).state?.revision ?? 0
  }

  private async read(c: Ctx): Promise<BlueprintChatState> {
    const state = (await readJsonIfValid(this.file(c), BlueprintChatState)) ?? emptyBlueprintChat()
    if (state.status === 'thinking' && !this.active.has(this.key(c))) {
      state.status = 'failed'
      state.error = 'The server stopped before the agent answered. Try again.'
      state.activity = []
      await this.write(c, state)
    }
    return state
  }

  private async write(c: Ctx, state: BlueprintChatState) {
    await mkdir(c.dir, { recursive: true })
    await writeJsonAtomic(this.file(c), state, BlueprintChatState)
  }

  private async respond(c: Ctx, chat: BlueprintChatState): Promise<BlueprintChatResponse> {
    return { chat, revision: await this.revision(c.root) }
  }

  async get(root: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    return this.respond(c, await this.read(c))
  }

  async send(root: string, message: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    await this.finished(root)
    this.assertIdle(c)
    const state = await this.read(c)
    // A failed message that was never answered is replaced, not stacked.
    if (state.status === 'failed' && state.messages.at(-1)?.role === 'user') state.messages.pop()
    state.messages.push({ id: newId('m'), role: 'user', text: message.trim(), at: now(), edit: null })
    return this.launch(c, state)
  }

  async retry(root: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    await this.finished(root)
    this.assertIdle(c)
    const state = await this.read(c)
    if (state.status !== 'failed' || state.messages.at(-1)?.role !== 'user') throw new HttpError(409, 'conflict', 'There is no unanswered message to retry.')
    return this.launch(c, state)
  }

  async cancel(root: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    const live = this.active.get(this.key(c))
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    return this.respond(c, await this.read(c))
  }

  /** A fresh conversation. Applied edits stay in the blueprint. */
  async clear(root: string): Promise<BlueprintChatResponse> {
    await this.cancel(root)
    const c = await this.ctx(root)
    const state = emptyBlueprintChat()
    await this.write(c, state)
    return this.respond(c, state)
  }

  /** Applies a proposed edit to the blueprint. */
  async apply(root: string, editId: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    this.assertIdle(c)
    const state = await this.read(c)
    const edit = state.messages.find((m) => m.edit?.id === editId)?.edit
    if (!edit) throw new HttpError(404, 'not_found', 'That suggestion is no longer in the chat.')
    if (edit.appliedAt && !edit.undoneAt) throw new HttpError(409, 'conflict', 'This change is already applied.')
    const { revision, before } = await this.blueprint.applyEdit(root, edit)
    await mkdir(join(c.dir, 'history'), { recursive: true })
    await writeJsonAtomic(this.snapshotFile(c, edit.id), before, Snapshot)
    Object.assign(edit, { appliedAt: now(), appliedRevision: revision, undoneAt: null })
    await this.write(c, state)
    return { chat: state, revision }
  }

  /** Puts the blueprint back as it was before an edit. Only the latest change can be undone. */
  async undo(root: string, editId: string): Promise<BlueprintChatResponse> {
    const c = await this.ctx(root)
    this.assertIdle(c)
    const state = await this.read(c)
    const edit = state.messages.find((m) => m.edit?.id === editId)?.edit
    if (!edit?.appliedAt || edit.undoneAt || edit.appliedRevision === null) throw new HttpError(409, 'conflict', 'This change is not applied.')
    const before = await readJsonIfValid(this.snapshotFile(c, edit.id), Snapshot)
    if (!before) throw new HttpError(409, 'conflict', 'The version before this change was not saved, so it cannot be undone.')
    const { revision } = await this.blueprint.applyEdit(root, { ...before, baseRevision: edit.appliedRevision })
    edit.undoneAt = now()
    await this.write(c, state)
    return { chat: state, revision }
  }

  private assertIdle(c: Ctx) {
    if (this.active.has(this.key(c))) throw new HttpError(409, 'conflict', 'The agent is still answering. Wait for it, or stop it.')
  }

  private async launch(c: Ctx, state: BlueprintChatState): Promise<BlueprintChatResponse> {
    state.status = 'thinking'
    state.error = null
    state.activity = []
    await this.write(c, state)
    const key = this.key(c)
    const ctrl = new AbortController()
    const done = this.execute(c, structuredClone(state), ctrl).finally(() => this.active.delete(key))
    this.active.set(key, { ctrl, done })
    return this.respond(c, state)
  }

  private async execute(c: Ctx, state: BlueprintChatState, ctrl: AbortController) {
    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => this.write(c, snap)).catch(() => {})
      return saving
    }
    try {
      const config = await this.config.read()
      const bp = await this.finished(c.root)
      const latest = state.messages.at(-1)!
      const history = state.messages.slice(0, -1).slice(-HISTORY_IN_PROMPT)
      const text = prompt('chat', {
        ...promptVars(c.sel),
        strategy: json(bp.strategy),
        plan: json(bp.plan),
        conversation: history.length ? json(forPrompt(history)) : '(this is the first message)',
        message: latest.text,
      })
      const r = await runStructured({
        runner: this.runner,
        schema: BlueprintChatReply,
        prompt: text,
        tag: 'blueprint:chat',
        cwd: c.root,
        model: config.models.strong,
        allowedTools: CHAT_TOOLS,
        timeoutMs: Math.round(config.agentTimeoutMs * 1.5),
        signal: ctrl.signal,
        onEvent: (e) => {
          if (e.type !== 'tool_use') return
          state.activity = [...state.activity, { tool: e.tool, summary: e.summary.slice(0, 200) }].slice(-MAX_ACTIVITY)
          void save()
        },
      })
      const d = r.data.edit
      state.messages.push({
        id: newId('m'),
        role: 'assistant',
        text: r.data.reply.trim(),
        at: now(),
        edit: d
          ? { id: newId('E'), summary: d.summary, changes: d.changes, strategy: d.strategy, plan: d.plan, baseRevision: bp.revision, appliedAt: null, appliedRevision: null, undoneAt: null }
          : null,
      })
      state.status = 'idle'
      state.error = null
    } catch (e) {
      if (e instanceof StructuredOutputError) await writeFile(join(c.dir, 'chat.raw.txt'), e.raw, 'utf8').catch(() => {})
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      state.status = 'failed'
      state.error = cancelled ? 'Stopped before the agent answered.' : e instanceof HttpError ? e.message : friendly(e)
    }
    state.activity = []
    await save()
  }
}
