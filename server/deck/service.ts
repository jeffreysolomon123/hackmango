// Deck: one structured agent call drafts the pitch deck and demo script from the
// finished blueprint; after that the deck is the team's to edit.
//   <project>/.hackmango/deck/<runId>_<candidateId>/{state.json, deck.json}
// state.json tracks the latest draft. deck.json is only replaced when a draft
// succeeds or the user saves, so a failed redraft never loses their edits.

import { createHash } from 'node:crypto'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BuildState } from '../../shared/build/schemas.ts'
import { ASSET_TYPES, Deck, DeckDraft, DeckState, deckFromDraft, isAssetName, type DeckResponse } from '../../shared/deck/schemas.ts'
import { SelectedProblem } from '../../shared/finder/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredCallError, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import { blueprintSlot, friendly, promptVars, selectedFile, type BlueprintService } from '../blueprint/service.ts'
import { buildDir } from '../build/service.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { hackmangoDir } from '../storage/runs.ts'
import { deckPrompt } from './prompt.ts'

export const deckDir = (root: string, slot: string) => join(hackmangoDir(root), 'deck', slot)
/** Pictures placed on slides, shared by every deck in the project (content-addressed, so never overwritten). */
export const assetsDir = (root: string) => join(hackmangoDir(root), 'deck', 'assets')
const MAX_ASSET_BYTES = 8 * 1024 * 1024
const filesIn = (dir: string) => ({ dir, state: join(dir, 'state.json'), deck: join(dir, 'deck.json'), raw: join(dir, 'deck.raw.txt') })

const now = () => new Date().toISOString()
const json = (v: unknown) => JSON.stringify(v, null, 2)

type Live = { slot: string; ctrl: AbortController; done: Promise<void> }

export class DeckService {
  private readonly active = new Map<string, Live>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly blueprint: BlueprintService

  constructor(deps: { runner: AgentRunner; config: ConfigStore; blueprint: BlueprintService }) {
    this.runner = deps.runner
    this.config = deps.config
    this.blueprint = deps.blueprint
  }

  async settled(root: string) {
    await this.active.get(root)?.done
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  /** The chosen problem and its finished blueprint, or null when there is nothing to pitch yet. */
  private async context(root: string) {
    const sel = await readJsonIfValid(selectedFile(root), SelectedProblem)
    if (!sel) return null
    const bp = await this.blueprint.get(root)
    if (bp.state?.status !== 'done' || !bp.strategy || !bp.plan) return null
    // planKey matches the build's (edits keep it); deckKey also changes with every edit, so an edited blueprint marks the deck out of date.
    const planKey = `${bp.state.problemKey}@${bp.state.finishedAt}`
    return { sel, slot: blueprintSlot(sel), planKey, deckKey: bp.state.revision ? `${planKey}#r${bp.state.revision}` : planKey, strategy: bp.strategy, plan: bp.plan }
  }

  /** The saved draft state. A `running` draft with no live process here is shown as interrupted. */
  private async readState(root: string, slot: string): Promise<DeckState | null> {
    const f = filesIn(deckDir(root, slot))
    const state = await readJsonIfValid(f.state, DeckState)
    if (state?.status === 'running' && this.active.get(root)?.slot !== slot) {
      state.status = 'interrupted'
      state.message = 'The server stopped while the deck was being drafted. Draft it again.'
      await writeJsonAtomic(f.state, state, DeckState)
    }
    return state
  }

  async get(root: string): Promise<DeckResponse> {
    const ctx = await this.context(root)
    if (!ctx) return { ready: false, state: null, deck: null, stale: false }
    const f = filesIn(deckDir(root, ctx.slot))
    const state = await this.readState(root, ctx.slot)
    const deck = await readJsonIfValid(f.deck, Deck)
    return { ready: true, state, deck, stale: !!deck && !!state && state.status !== 'running' && state.planKey !== ctx.deckKey }
  }

  /** Drafts the deck in the background. An existing deck stays until the new draft succeeds. */
  async start(root: string): Promise<DeckState> {
    const ctx = await this.context(root)
    if (!ctx) throw new HttpError(409, 'conflict', 'Finish the blueprint first: the deck is written from it.')
    if (this.active.has(root)) throw new HttpError(409, 'conflict', 'The deck is already being drafted.')
    const f = filesIn(deckDir(root, ctx.slot))
    await mkdir(f.dir, { recursive: true })
    const prev = await this.readState(root, ctx.slot)
    const state: DeckState = { planKey: ctx.deckKey, status: 'running', startedAt: now(), finishedAt: null, agentCalls: prev?.agentCalls ?? 0, message: null }
    await writeJsonAtomic(f.state, state, DeckState)

    const ctrl = new AbortController()
    const done = this.execute(root, ctx, state, ctrl).finally(() => this.active.delete(root))
    this.active.set(root, { slot: ctx.slot, ctrl, done })
    return state
  }

  async cancel(root: string): Promise<DeckState | null> {
    const live = this.active.get(root)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    const ctx = await this.context(root)
    return ctx ? this.readState(root, ctx.slot) : null
  }

  /** Saves the user's edits. */
  async save(root: string, deck: Deck): Promise<Deck> {
    const ctx = await this.context(root)
    if (!ctx) throw new HttpError(409, 'conflict', 'There is no blueprint to keep a deck for.')
    if (this.active.get(root)?.slot === ctx.slot) throw new HttpError(409, 'conflict', 'The deck is being redrafted. Wait for it to finish, or stop it.')
    const f = filesIn(deckDir(root, ctx.slot))
    await mkdir(f.dir, { recursive: true })
    await writeJsonAtomic(f.deck, deck, Deck)
    return deck
  }

  /** Saves an uploaded picture and returns its file name (served by GET /api/deck/assets/:name). */
  async saveAsset(root: string, type: string, data: Buffer): Promise<string> {
    const ext = ASSET_TYPES[type as keyof typeof ASSET_TYPES]
    if (!ext) throw new HttpError(400, 'validation', 'Pictures must be PNG, JPEG, GIF or WebP.')
    if (!data.length) throw new HttpError(400, 'validation', 'The picture is empty.')
    if (data.length > MAX_ASSET_BYTES) throw new HttpError(400, 'validation', 'Pictures can be up to 8 MB.')
    const name = `${createHash('sha256').update(data).digest('hex').slice(0, 24)}.${ext}`
    await mkdir(assetsDir(root), { recursive: true })
    const file = join(assetsDir(root), name)
    if (!(await stat(file).catch(() => null))) await writeFile(file, data)
    return name
  }

  /** The file of an uploaded picture, or null. */
  async assetFile(root: string, name: string): Promise<string | null> {
    if (!isAssetName(name)) return null
    const file = join(assetsDir(root), name)
    return (await stat(file).catch(() => null))?.isFile() ? file : null
  }

  /** The deck as the chat agent works on it: the saved deck plus what it was made from. */
  async chatContext(root: string) {
    const ctx = await this.context(root)
    if (!ctx) throw new HttpError(409, 'conflict', 'There is no blueprint to keep a deck for.')
    const deck = await readJsonIfValid(filesIn(deckDir(root, ctx.slot)).deck, Deck)
    if (!deck) throw new HttpError(409, 'conflict', 'Draft the deck before discussing it.')
    return { ...ctx, dir: deckDir(root, ctx.slot), deck }
  }

  /** What the build has finished, so the deck does not claim more than exists. */
  private async buildProgress(root: string, ctx: NonNullable<Awaited<ReturnType<DeckService['context']>>>): Promise<string | null> {
    const state = await readJsonIfValid(join(buildDir(root, ctx.slot), 'state.json'), BuildState)
    if (!state || state.planKey !== ctx.planKey) return null
    const tasks = ctx.plan.milestones.flatMap((m) => m.tasks)
    return json({
      status: state.status,
      tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: state.tasks[t.id]?.status ?? 'pending', summary: state.tasks[t.id]?.summary ?? null })),
    })
  }

  private async execute(root: string, ctx: NonNullable<Awaited<ReturnType<DeckService['context']>>>, state: DeckState, ctrl: AbortController) {
    const f = filesIn(deckDir(root, ctx.slot))
    const config = await this.config.read()
    const vars = promptVars(ctx.sel)
    const plan = {
      stack: ctx.plan.stack.map((x) => ({ layer: x.layer, choice: x.choice, purpose: x.purpose, sponsor: x.sponsor })),
      architecture: ctx.plan.architecture.nodes.map((n) => n.title),
      milestones: ctx.plan.milestones.map((m) => ({ name: m.name, demoable: m.demoable })),
    }
    try {
      const r = await runStructured({
        runner: this.runner,
        schema: DeckDraft,
        prompt: deckPrompt({
          problem: vars.problem,
          hackathon: vars.hackathon,
          evidence: vars.evidence,
          strategy: json(ctx.strategy),
          plan: json(plan),
          build: await this.buildProgress(root, ctx),
        }),
        tag: 'deck',
        cwd: root,
        model: config.models.strong,
        allowedTools: [],
        timeoutMs: config.agentTimeoutMs,
        signal: ctrl.signal,
      })
      state.agentCalls += r.record.processes
      const deck: Deck = deckFromDraft(r.data)
      await writeJsonAtomic(f.deck, deck, Deck)
      state.status = 'done'
      state.message = null
    } catch (e) {
      if (e instanceof StructuredCallError || e instanceof StructuredOutputError) state.agentCalls += e.record.processes
      if (e instanceof StructuredOutputError) await writeFile(f.raw, e.raw, 'utf8').catch(() => {})
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      const paused = e instanceof AgentCallError && (e.kind === 'quota' || e.kind === 'auth')
      state.status = cancelled ? 'cancelled' : paused ? 'interrupted' : 'failed'
      state.message = cancelled
        ? 'Stopped.'
        : e instanceof StructuredOutputError
          ? 'The agent’s answer did not match the deck format, even after a repair attempt. Try again.'
          : friendly(e)
    }
    state.finishedAt = now()
    await writeJsonAtomic(f.state, state, DeckState).catch(() => {})
  }
}
