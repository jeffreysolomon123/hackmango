// Build: runs the blueprint's tasks in order, one coding-agent call per task, in the
// project folder. Each build keeps its state and an append-only event log:
//   <project>/.hackmango/build/<runId>_<candidateId>/{state.json, events.jsonl}
// A task is only marked done when its agent call ends with a report, so a paused,
// failed or interrupted build resumes at the first task that is not done.

import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, readFile, rm } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import type { BlueprintPlan, BlueprintStrategy, PlanTask } from '../../shared/blueprint/schemas.ts'
import { BuildReport, BuildState, type BuildEvent, type BuildEventInput, type BuildResponse } from '../../shared/build/schemas.ts'
import { SelectedProblem } from '../../shared/finder/schemas.ts'
import { lastJsonBlock } from '../agents/extract-json.ts'
import type { AgentRunner } from '../agents/runner.ts'
import { oneLine } from '../agents/sanitize.ts'
import { AgentCallError, BUILD_TOOLS, type AgentEvent } from '../agents/types.ts'
import { blueprintSlot, friendly, selectedFile, type BlueprintService } from '../blueprint/service.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { isInside } from '../project/paths.ts'
import { readJsonIfValid, writeJsonAtomic } from '../storage/atomic.ts'
import { hackmangoDir } from '../storage/runs.ts'
import { taskPrompt } from './prompt.ts'

/** A coding task takes far longer than a research call: installs, test runs, retries. */
const MIN_TASK_TIMEOUT_MS = 30 * 60_000
const MAX_FILE_CHARS = 60_000
const MAX_OUTPUT_CHARS = 4_000
const MAX_NOTE_CHARS = 2_000

export const buildDir = (root: string, slot: string) => join(hackmangoDir(root), 'build', slot)
const filesIn = (dir: string) => ({ dir, state: join(dir, 'state.json'), events: join(dir, 'events.jsonl') })

const now = () => new Date().toISOString()
const slash = (p: string) => p.replace(/\\/g, '/')

/** The event log of one build: kept in memory for the poll endpoint, appended to disk in order. */
class BuildLog {
  readonly events: BuildEvent[] = []
  private queue: Promise<unknown> = Promise.resolve()
  readonly file: string

  private constructor(file: string) {
    this.file = file
  }

  static async open(file: string) {
    const log = new BuildLog(file)
    const raw = await readFile(file, 'utf8').catch(() => '')
    for (const line of raw.split('\n')) {
      if (!line) continue
      try {
        log.events.push(JSON.parse(line) as BuildEvent)
      } catch {
        // A torn last line from a crash: skip it.
      }
    }
    // Start the next event on a fresh line after a torn one.
    if (raw && !raw.endsWith('\n')) await appendFile(file, '\n', 'utf8').catch(() => {})
    return log
  }

  append(input: BuildEventInput) {
    const event = { ...input, at: now() } as BuildEvent
    this.events.push(event)
    this.queue = this.queue.then(() => appendFile(this.file, JSON.stringify(event) + '\n', 'utf8')).catch(() => {})
  }

  flushed() {
    return this.queue
  }
}

type Context = { slot: string; planKey: string; strategy: BlueprintStrategy; plan: BlueprintPlan; briefPath: string }
type Live = { slot: string; ctrl: AbortController; done: Promise<void>; state: BuildState }

/** The agent's closing report, or a stand-in when it ended without one. */
function reportOf(text: string, task: PlanTask): BuildReport {
  const block = lastJsonBlock(text)
  if (block) {
    try {
      return BuildReport.parse(JSON.parse(block))
    } catch {
      /* fall through */
    }
  }
  const last = text.trim().split('\n').filter(Boolean).pop() ?? ''
  return {
    status: 'done',
    summary: oneLine(last, 240) || 'The agent finished without a summary.',
    checks: task.acceptance.map((a) => ({ text: a, pass: null, note: 'The agent did not report on this check.' })),
  }
}

/** What the agent says, minus the closing report block (the screen shows that as checks). */
const spoken = (text: string) => text.replace(/```json\s*[\s\S]*?```\s*$/, '').trim()

/** Drops the shell's own trailer, then keeps the end of long output. */
function tidyOutput(text: string) {
  const t = text.replace(/\n?Shell cwd was reset to .*$/s, '').replace(/\s+$/, '')
  return t.length > MAX_OUTPUT_CHARS ? '…' + t.slice(-MAX_OUTPUT_CHARS) : t
}

export class BuildService {
  private readonly active = new Map<string, Live>()
  private readonly logs = new Map<string, Promise<BuildLog>>()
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

  private log(file: string) {
    let p = this.logs.get(file)
    if (!p) {
      p = BuildLog.open(file)
      this.logs.set(file, p)
      p.catch(() => this.logs.delete(file))
    }
    return p
  }

  /** The finished blueprint of the chosen problem, or null when there is nothing to build from. */
  private async context(root: string): Promise<Context | null> {
    const sel = await readJsonIfValid(selectedFile(root), SelectedProblem)
    if (!sel) return null
    const bp = await this.blueprint.get(root)
    if (bp.state?.status !== 'done' || !bp.strategy || !bp.plan || !bp.briefPath) return null
    return { slot: blueprintSlot(sel), planKey: `${bp.state.problemKey}@${bp.state.finishedAt}`, strategy: bp.strategy, plan: bp.plan, briefPath: bp.briefPath }
  }

  /** The saved state for this blueprint. A `running` build with no live process here is shown as paused. */
  private async readState(root: string, ctx: Context): Promise<BuildState | null> {
    const live = this.active.get(root)
    if (live?.slot === ctx.slot) return live.state
    const f = filesIn(buildDir(root, ctx.slot))
    const state = await readJsonIfValid(f.state, BuildState)
    if (!state || state.planKey !== ctx.planKey) return null
    if (state.status === 'running') {
      state.status = 'paused'
      state.message = 'The server stopped during the build. Resume to carry on from this task.'
      for (const t of Object.values(state.tasks)) if (t.status === 'running') Object.assign(t, { status: 'pending', startedAt: null })
      await writeJsonAtomic(f.state, state, BuildState)
    }
    return state
  }

  async get(root: string, after = 0, run = ''): Promise<BuildResponse> {
    const ctx = await this.context(root)
    const state = ctx && (await this.readState(root, ctx))
    if (!ctx || !state) return { state: null, events: [], next: 0 }
    const log = await this.log(filesIn(buildDir(root, ctx.slot)).events)
    const from = run === state.runId ? Math.max(0, after) : 0
    return { state, events: log.events.slice(from), next: log.events.length }
  }

  /** Starts the build, or resumes it at the first task that is not done. */
  async start(root: string): Promise<BuildState> {
    const ctx = await this.context(root)
    if (!ctx) throw new HttpError(409, 'conflict', 'Finish the blueprint first: the build follows its tasks.')
    if (this.active.has(root)) throw new HttpError(409, 'conflict', 'A build is already running in this project.')
    const f = filesIn(buildDir(root, ctx.slot))
    let state = await this.readState(root, ctx)
    // A finished build resumes when an edit to the blueprint added tasks it has not done.
    const allDone = ctx.plan.milestones.every((m) => m.tasks.every((t) => state?.tasks[t.id]?.status === 'done'))
    if (state?.status === 'done' && allDone) throw new HttpError(409, 'conflict', 'This build is already finished.')

    if (!state) {
      // A new build (or a redrafted blueprint): drop the old log with the old state.
      this.logs.delete(f.events)
      await rm(f.dir, { recursive: true, force: true })
      await mkdir(f.dir, { recursive: true })
      state = {
        runId: randomUUID(),
        planKey: ctx.planKey,
        status: 'running',
        tasks: {},
        currentTask: null,
        startedAt: now(),
        finishedAt: null,
        spentMs: 0,
        agentCalls: 0,
        message: null,
        notes: [],
      }
    }
    state.status = 'running'
    state.message = null
    state.finishedAt = null
    await writeJsonAtomic(f.state, state, BuildState)
    const log = await this.log(f.events)
    log.append({ type: 'status', status: 'running', message: null })

    const ctrl = new AbortController()
    const done = this.execute(root, ctx, state, log, ctrl).finally(() => this.active.delete(root))
    this.active.set(root, { slot: ctx.slot, ctrl, done, state })
    return state
  }

  /** Stops the agent now. Files it already wrote stay; the task is retried on resume. */
  async pause(root: string): Promise<BuildState | null> {
    const live = this.active.get(root)
    if (live) {
      live.ctrl.abort()
      await live.done
    }
    const ctx = await this.context(root)
    return ctx ? this.readState(root, ctx) : null
  }

  /** A note from the user. The running task cannot hear it; every later task gets it. */
  async note(root: string, text: string): Promise<BuildState> {
    const ctx = await this.context(root)
    const state = ctx && (await this.readState(root, ctx))
    if (!ctx || !state) throw new HttpError(409, 'conflict', 'Start the build before sending notes.')
    const f = filesIn(buildDir(root, ctx.slot))
    state.notes.push({ at: now(), text: text.slice(0, MAX_NOTE_CHARS) })
    await writeJsonAtomic(f.state, structuredClone(state), BuildState)
    ;(await this.log(f.events)).append({ type: 'note', text: text.slice(0, MAX_NOTE_CHARS) })
    return state
  }

  private async execute(root: string, ctx: Context, state: BuildState, log: BuildLog, ctrl: AbortController) {
    const f = filesIn(buildDir(root, ctx.slot))
    const config = await this.config.read()
    const timeoutMs = Math.max(MIN_TASK_TIMEOUT_MS, config.agentTimeoutMs * 5)
    const briefPath = slash(relative(root, ctx.briefPath))
    const all = ctx.plan.milestones.flatMap((m) => m.tasks.map((t) => ({ m, t })))
    const titles = new Map(all.map(({ t }) => [t.id, t.title]))

    let saving: Promise<unknown> = Promise.resolve()
    const save = () => {
      const snap = structuredClone(state)
      saving = saving.then(() => writeJsonAtomic(f.state, snap, BuildState)).catch(() => {})
      return saving
    }
    const stop = (status: 'paused' | 'failed', message: string) => {
      state.status = status
      state.message = message
      log.append({ type: 'status', status, message })
    }

    for (const { m, t } of all) {
      if (state.tasks[t.id]?.status === 'done') continue
      if (ctrl.signal.aborted) {
        stop('paused', `Paused before ${t.id}. Resume to carry on.`)
        break
      }
      const started = Date.now()
      state.currentTask = t.id
      state.tasks[t.id] = { status: 'running', startedAt: now(), finishedAt: null, summary: null, checks: [] }
      log.append({ type: 'task_start', task: t.id })
      await save()

      const done = all.filter((x) => state.tasks[x.t.id]?.status === 'done').map((x) => ({ id: x.t.id, title: titles.get(x.t.id)!, summary: state.tasks[x.t.id].summary ?? '' }))
      const prompt = taskPrompt({ productName: ctx.strategy.productName, briefPath, milestone: m, task: t, done, notes: state.notes.map((n) => n.text) })
      const feed = this.feed(root, log)
      try {
        const r = await this.runner.call(
          { prompt, cwd: root, model: config.models.standard, allowedTools: [...BUILD_TOOLS], access: 'build', timeoutMs, signal: ctrl.signal, tag: `build:${t.id}` },
          feed.onEvent,
        )
        await feed.settled()
        state.agentCalls++
        state.spentMs += Date.now() - started
        const report = reportOf(r.text, t)
        const status = report.status === 'done' ? 'done' : 'blocked'
        state.tasks[t.id] = { ...state.tasks[t.id], status, finishedAt: now(), summary: report.summary, checks: report.checks }
        log.append({ type: 'task_end', task: t.id, status, summary: report.summary, checks: report.checks })
        if (status === 'blocked') {
          stop('failed', `${t.id} is blocked: ${report.summary}`)
          break
        }
        await save()
      } catch (e) {
        await feed.settled()
        state.agentCalls++
        state.spentMs += Date.now() - started
        const kind = e instanceof AgentCallError ? e.kind : 'other'
        const cancelled = ctrl.signal.aborted || kind === 'cancelled'
        if (cancelled || kind === 'quota' || kind === 'auth' || kind === 'not_installed') {
          // Not the task's fault: put it back and wait for the user.
          state.tasks[t.id] = { status: 'pending', startedAt: null, finishedAt: null, summary: null, checks: [] }
          stop('paused', cancelled ? `Paused during ${t.id}. What it already wrote is kept; resume to carry on.` : friendly(e))
        } else {
          const message = kind === 'timeout' ? `${t.id} ran for ${Math.round(timeoutMs / 60_000)} minutes without finishing.` : friendly(e)
          state.tasks[t.id] = { ...state.tasks[t.id], status: 'failed', finishedAt: now(), summary: message }
          log.append({ type: 'task_end', task: t.id, status: 'failed', summary: message, checks: [] })
          stop('failed', `${message} Resume to try ${t.id} again.`)
        }
        break
      }
    }

    if (state.status === 'running') {
      state.status = 'done'
      state.message = null
      state.currentTask = null
      log.append({ type: 'status', status: 'done', message: null })
    }
    state.finishedAt = now()
    await save()
    await log.flushed()
  }

  /** Turns one agent call's events into build events, in order (file reads are async, so they are chained). */
  private feed(root: string, log: BuildLog) {
    const calls = new Map<string, { tool: string; path: string | null; input: Record<string, unknown> }>()
    let chain: Promise<unknown> = Promise.resolve()
    const then = (fn: () => void | Promise<void>) => {
      chain = chain.then(fn).catch(() => {})
    }
    const rel = (p: unknown) => {
      if (typeof p !== 'string' || !p) return null
      const abs = isAbsolute(p) ? p : resolve(root, p)
      return isInside(root, abs) ? slash(relative(root, abs)) : slash(p)
    }
    const lines = (s: unknown) => (typeof s === 'string' && s ? s.replace(/\n$/, '').split('\n').length : 0)

    const onEvent = (e: AgentEvent) => {
      if (e.type === 'text') {
        const text = spoken(e.text)
        if (text) then(() => log.append({ type: 'say', text }))
      } else if (e.type === 'tool_use') {
        const input = e.input ?? {}
        const id = e.id ?? randomUUID()
        const path = rel(input.file_path)
        let target = e.summary
        let meta = ''
        if (e.tool === 'Bash') target = oneLine(String(input.command ?? ''), 300)
        else if (path && ['Read', 'Write', 'Edit'].includes(e.tool)) target = path
        if (e.tool === 'Write') meta = `+${lines(input.content)}`
        if (e.tool === 'Edit') meta = `+${lines(input.new_string)} -${lines(input.old_string)}`
        calls.set(id, { tool: e.tool, path, input })
        then(() => log.append({ type: 'tool', id, tool: e.tool, target, meta }))
      } else if (e.type === 'tool_result') {
        const id = e.id ?? ''
        const call = calls.get(id)
        const output = call?.tool === 'Bash' || e.isError ? tidyOutput(e.text ?? '') : ''
        then(async () => {
          log.append({ type: 'tool_done', id, error: e.isError, output })
          if (!call?.path || e.isError || (call.tool !== 'Write' && call.tool !== 'Edit')) return
          // Write carries the whole file; after an Edit, read what is on disk now.
          const content =
            call.tool === 'Write' && typeof call.input.content === 'string'
              ? call.input.content
              : await readFile(resolve(root, call.path), 'utf8').catch(() => null)
          if (content === null) return
          log.append({ type: 'file', path: call.path, content: content.slice(0, MAX_FILE_CHARS), truncated: content.length > MAX_FILE_CHARS, created: call.tool === 'Write' })
        })
      }
    }
    return { onEvent, settled: () => chain }
  }
}
