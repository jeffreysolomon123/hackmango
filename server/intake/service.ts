// Intake: read the hackathon's page with the user's agent and extract the
// HackathonContext (same prompt as the Finder's context stage). Runs in the
// background; the page polls. The user then edits and confirms the result,
// which becomes .hackmango/hackathon.json, the details every later step uses.
//
//   .hackmango/intake/state.json   job status, source, activity
//   .hackmango/intake/parsed.json  the agent's last result (unconfirmed draft)
//   .hackmango/hackathon.json      confirmed details (also written by the Finder's gate)

import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { HackathonContext } from '../../shared/finder/schemas.ts'
import { IntakeState, type IntakeResponse, type IntakeSource } from '../../shared/intake/schemas.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { runStructured, StructuredOutputError } from '../agents/structured.ts'
import { AgentCallError } from '../agents/types.ts'
import type { ConfigStore } from '../config.ts'
import { renderPrompt } from '../finder/prompts.ts'
import { HttpError } from '../http.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { hackmangoDir } from '../storage/runs.ts'
import { contextSource } from '../web/context-source.ts'
import type { PageReader } from '../web/page-text.ts'

const MAX_ACTIVITY = 30
const now = () => new Date().toISOString()

const files = (root: string) => ({
  state: join(hackmangoDir(root), 'intake', 'state.json'),
  parsed: join(hackmangoDir(root), 'intake', 'parsed.json'),
  raw: join(hackmangoDir(root), 'intake', 'parse.raw.txt'),
  confirmed: join(hackmangoDir(root), 'hackathon.json'),
})

function friendly(e: unknown): string {
  if (e instanceof StructuredOutputError) return 'The agent read the page but its answer did not match the expected format, even after a repair attempt. Try again, or paste the page text instead.'
  if (e instanceof AgentCallError) {
    if (e.kind === 'quota') return 'Your agent hit its usage limit. Wait for it to reset, then parse again.'
    if (e.kind === 'auth') return 'Your agent is not logged in. Log in (claude /login), then parse again.'
    if (e.kind === 'not_installed') return 'No coding agent was found. Install Claude Code, then parse again.'
    if (e.kind === 'timeout') return 'The agent took too long to read the page, twice. Try again, or paste the page text instead.'
    if (e.kind === 'cancelled') return 'Stopped.'
  }
  return e instanceof Error ? e.message : 'Something went wrong.'
}

export class IntakeService {
  private readonly active = new Map<string, { ctrl: AbortController; done: Promise<void> }>()
  private readonly runner: AgentRunner
  private readonly config: ConfigStore
  private readonly readPages: PageReader

  constructor(deps: { runner: AgentRunner; config: ConfigStore; readPages: PageReader }) {
    this.runner = deps.runner
    this.config = deps.config
    this.readPages = deps.readPages
  }

  async settled(root: string) {
    await this.active.get(root)?.done
  }

  async shutdown() {
    const all = [...this.active.values()]
    for (const a of all) a.ctrl.abort()
    await Promise.allSettled(all.map((a) => a.done))
  }

  private async readState(root: string) {
    const state = await readJsonIfValid(files(root).state, IntakeState)
    if (state?.status === 'running' && !this.active.has(root)) {
      state.status = 'interrupted'
      state.message = 'The server stopped while reading the page. Parse again.'
      await writeJsonAtomic(files(root).state, state, IntakeState)
    }
    return state
  }

  async get(root: string): Promise<IntakeResponse> {
    const f = files(root)
    return {
      state: await this.readState(root),
      parsed: await readJsonIfValid(f.parsed, HackathonContext),
      confirmed: await readJsonIfValid(f.confirmed, HackathonContext),
    }
  }

  async parse(root: string, source: IntakeSource): Promise<IntakeState> {
    if (this.active.has(root)) throw new HttpError(409, 'conflict', 'The page is already being read.')
    const state: IntakeState = { status: 'running', source, startedAt: now(), finishedAt: null, message: null, activity: [] }
    await writeJsonAtomic(files(root).state, state, IntakeState)
    const ctrl = new AbortController()
    const done = this.execute(root, source, state, ctrl).finally(() => this.active.delete(root))
    this.active.set(root, { ctrl, done })
    return state
  }

  async cancel(root: string) {
    const live = this.active.get(root)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    return this.readState(root)
  }

  /** The user's checked details become the project's hackathon.json. */
  async confirm(root: string, ctx: HackathonContext) {
    const f = files(root)
    await writeJsonAtomic(f.confirmed, ctx, HackathonContext)
    await writeJsonAtomic(f.parsed, ctx, HackathonContext)
    return ctx
  }

  private async execute(root: string, source: IntakeSource, state: IntakeState, ctrl: AbortController) {
    const f = files(root)
    const config = await this.config.read()
    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => writeJsonAtomic(f.state, snap, IntakeState)).catch(() => {})
      return saving
    }
    try {
      const src = await contextSource(source, this.readPages, (tool, summary) => {
        state.activity = [...state.activity, { at: now(), tool, summary }].slice(-MAX_ACTIVITY)
        void save()
      })
      if (ctrl.signal.aborted) throw new AgentCallError('cancelled', 'Cancelled.')
      const r = await runStructured({
        runner: this.runner,
        schema: HackathonContext,
        prompt: renderPrompt('context', src.vars),
        tag: 'context',
        cwd: root,
        model: config.models.standard,
        allowedTools: src.tools,
        timeoutMs: config.agentTimeoutMs,
        signal: ctrl.signal,
        onEvent: (e) => {
          if (e.type !== 'tool_use') return
          state.activity = [...state.activity, { at: now(), tool: e.tool, summary: e.summary.slice(0, 200) }].slice(-MAX_ACTIVITY)
          void save()
        },
      })
      const ctx = r.data
      if (!ctx.url && source.url) ctx.url = source.url
      await writeJsonAtomic(f.parsed, ctx, HackathonContext)
      state.status = 'done'
      // A blocked site plus a near-empty answer: say why, and what to do, instead of showing blanks.
      state.message =
        src.blocked && ctx.confidence < 0.5
          ? 'This site blocks automated reading, so little could be found. Open the page in your browser, copy everything (Ctrl+A, Ctrl+C), and paste it with "Paste the page text instead".'
          : null
    } catch (e) {
      if (e instanceof StructuredOutputError) await writeFile(f.raw, e.raw, 'utf8').catch(() => {})
      const cancelled = ctrl.signal.aborted || (e instanceof AgentCallError && e.kind === 'cancelled')
      state.status = cancelled ? 'cancelled' : 'failed'
      state.message = cancelled ? 'Stopped.' : friendly(e)
    }
    state.finishedAt = now()
    await save()
  }
}
