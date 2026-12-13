// Codex adapter (spec §5). Runs `codex exec --json`, prompt on stdin ("-"), and maps
// its JSONL events to the shared event stream:
//   thread.started {thread_id}
//   item.started / item.completed {item: {id, type, ...}}   agent_message, command_execution,
//                                                           file_change, web_search, mcp_tool_call, …
//   turn.completed {usage: {input_tokens, cached_input_tokens, output_tokens}}
//   turn.failed {error: {message}} · error {message}
// Codex cannot limit itself to a named tool list the way Claude Code can, so access
// is enforced by its sandbox: research calls run `--sandbox read-only` (look, never
// change), Build runs `--sandbox workspace-write`. Web search is on only when the
// call was given WebSearch/WebFetch. No bypass flag is ever passed.
//
// Written from Codex's documented event format; not yet run against a real install
// here, so the parser is lenient and ignores anything it does not know.

import type { TokenUsage } from '../../shared/tokens.ts'
import { streamProcess } from './process.ts'
import { execCli, mapModel, resolveCommand, type CliCommand, type TierModels } from './resolve.ts'
import { classifyFailure, oneLine } from './sanitize.ts'
import {
  AgentCallError,
  assertSafeTools,
  FORBIDDEN_FLAGS,
  type AgentAdapter,
  type AgentEvent,
  type AgentRunOptions,
  type AgentStatus,
} from './types.ts'

const NO_MODELS: TierModels = { cheap: '', standard: '', strong: '' }

export function buildCodexArgs(opts: Pick<AgentRunOptions, 'model' | 'allowedTools' | 'access'>, tiers: TierModels = NO_MODELS): string[] {
  assertSafeTools(opts.allowedTools, opts.access)
  const build = opts.access === 'build'
  const web = opts.allowedTools.some((t) => t === 'WebSearch' || t === 'WebFetch')
  const args = ['exec', '--json', '--skip-git-repo-check', '--sandbox', build ? 'workspace-write' : 'read-only']
  const model = mapModel(opts.model, tiers)
  if (model) args.push('--model', model)
  // -c values are TOML, with a bare-string fallback, so no quotes are needed (and none
  // may be used: on Windows the npm shim runs through a shell).
  args.push('-c', 'approval_policy=never', '-c', `web_search=${web ? 'live' : 'disabled'}`)
  if (build) args.push('-c', 'sandbox_workspace_write.network_access=true') // npm install and friends
  args.push('-')
  for (const f of FORBIDDEN_FLAGS)
    if (args.some((a) => a.includes(f))) throw new AgentCallError('other', `Refusing to pass ${f} to an agent.`)
  return args
}

/** Parser state across lines of one run. */
export type CodexRun = {
  text: string
  sessionId: string | null
  usage: TokenUsage | null
  completed: boolean
  failure: string | null
  started: Set<string>
}

export const newCodexRun = (): CodexRun => ({ text: '', sessionId: null, usage: null, completed: false, failure: null, started: new Set() })

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p

/** Codex counts cached tokens inside input_tokens; split them out so totals are not doubled. */
export function codexUsage(u: unknown): TokenUsage | null {
  if (!u || typeof u !== 'object') return null
  const o = u as Record<string, unknown>
  const cached = num(o.cached_input_tokens)
  const usage = { input: Math.max(0, num(o.input_tokens) - cached), cacheRead: cached, cacheWrite: 0, output: num(o.output_tokens) }
  return usage.input + usage.cacheRead + usage.output > 0 ? usage : null
}

/** Maps one JSONL line to normalized events. `detail` adds ids, inputs and outputs (Build). */
export function parseCodexLine(line: string, run: CodexRun, detail = false): AgentEvent[] {
  let j: Record<string, unknown>
  try {
    j = JSON.parse(line)
  } catch {
    return []
  }
  if (!j || typeof j !== 'object') return []
  switch (j.type) {
    case 'thread.started':
      run.sessionId = str(j.thread_id) || null
      return [{ type: 'init', sessionId: run.sessionId, model: null, tools: [] }]
    case 'turn.completed': {
      run.completed = true
      const u = codexUsage(j.usage)
      if (u)
        run.usage = run.usage
          ? { input: run.usage.input + u.input, output: run.usage.output + u.output, cacheRead: run.usage.cacheRead + u.cacheRead, cacheWrite: 0 }
          : u
      return []
    }
    case 'turn.failed':
      run.failure = str((j.error as Record<string, unknown> | undefined)?.message) || 'Codex reported a failed turn.'
      return []
    case 'error':
      // Often a transient notice (a reconnect); only fatal if the turn never completes.
      run.failure = str(j.message) || run.failure
      return []
    case 'item.started':
    case 'item.updated':
    case 'item.completed':
      return itemEvents(j.type, (j.item ?? {}) as Record<string, unknown>, run, detail)
    default:
      return []
  }
}

function itemEvents(phase: string, item: Record<string, unknown>, run: CodexRun, detail: boolean): AgentEvent[] {
  const id = str(item.id) || `codex-${Math.random().toString(16).slice(2, 10)}`
  const done = phase === 'item.completed'
  const out: AgentEvent[] = []
  const emitUse = (tool: string, summary: string, input: Record<string, unknown>, key = id) => {
    if (run.started.has(key)) return
    run.started.add(key)
    const e: AgentEvent = { type: 'tool_use', tool, summary: oneLine(summary) }
    if (detail) Object.assign(e, { id: key, input })
    out.push(e)
  }
  const emitResult = (isError: boolean, text: string, key = id) => {
    const e: AgentEvent = { type: 'tool_result', isError, summary: `${text.length.toLocaleString('en-US')} chars` }
    if (detail) Object.assign(e, { id: key, text })
    out.push(e)
  }

  switch (item.type) {
    case 'agent_message':
      if (done && str(item.text)) {
        run.text = str(item.text)
        out.push({ type: 'text', text: run.text })
      }
      break
    case 'command_execution': {
      const command = str(item.command)
      emitUse('Bash', command, { command })
      if (done) emitResult(item.status === 'failed' || (typeof item.exit_code === 'number' && item.exit_code !== 0), str(item.aggregated_output))
      break
    }
    case 'file_change':
      if (!done) break
      ;(Array.isArray(item.changes) ? item.changes : []).forEach((c: Record<string, unknown>, i: number) => {
        const path = str(c?.path)
        const tool = c?.kind === 'add' ? 'Write' : c?.kind === 'delete' ? 'Delete' : 'Edit'
        const key = `${id}:${i}`
        emitUse(tool, base(path), { file_path: path }, key) // Build reads the file from disk afterwards
        emitResult(item.status === 'failed', '', key)
      })
      break
    case 'web_search': {
      const query = str(item.query)
      emitUse('WebSearch', query, { query })
      if (done) emitResult(false, '')
      break
    }
    case 'mcp_tool_call': {
      emitUse(`mcp:${str(item.server)}.${str(item.tool)}`, str(item.tool), {})
      if (done) emitResult(item.status === 'failed', '')
      break
    }
  }
  return out
}

export class CodexAdapter implements AgentAdapter {
  readonly name = 'codex' as const
  private cmd: Promise<CliCommand> | null = null
  private readonly override: CliCommand | undefined
  private readonly tiers: TierModels

  /** `command` lets tests run a fake CLI; `models` maps the pipeline's tiers to Codex models. */
  constructor(opts: { command?: CliCommand; models?: TierModels } = {}) {
    this.override = opts.command
    this.tiers = opts.models ?? NO_MODELS
  }

  private command() {
    if (this.override) return Promise.resolve(this.override)
    return (this.cmd ??= resolveCommand('codex', 'CODEX_PATH'))
  }

  async *run(opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    const args = buildCodexArgs(opts, this.tiers)
    const cmd = await this.command()
    const run = newCodexRun()
    const started = Date.now()

    for await (const item of streamProcess(cmd.command, [...cmd.prefixArgs, ...args], {
      cwd: opts.cwd,
      input: opts.prompt,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      shell: cmd.shell,
    })) {
      if (item.kind === 'line') {
        yield* parseCodexLine(item.line, run, opts.access === 'build')
        continue
      }
      if (item.reason === 'cancelled') return yield { type: 'error', kind: 'cancelled', message: 'Cancelled.' }
      if (item.reason === 'timeout') return yield { type: 'error', kind: 'timeout', message: `No answer within ${Math.round(opts.timeoutMs / 1000)}s.` }
      if (item.reason === 'spawn_error')
        return yield { type: 'error', kind: 'not_installed', message: 'Could not start Codex. Is it installed and on your PATH?' }
      if (run.completed && item.code === 0)
        return yield { type: 'result', text: run.text, sessionId: run.sessionId, isError: false, durationMs: Date.now() - started, costUsd: null, usage: run.usage }
      const text = `${run.failure ?? ''}\n${item.stderr}`
      const kind = classifyFailure(text) ?? 'crash'
      const detail = (run.failure || item.stderr).trim().split('\n').slice(-3).join(' ').slice(0, 300)
      return yield { type: 'error', kind, message: detail || `Codex exited with code ${item.code}.` }
    }
  }
}

/** Installed? Version? Logged in? Never returns account details. */
export async function codexStatus(command?: CliCommand): Promise<AgentStatus> {
  const cmd = command ?? (await resolveCommand('codex', 'CODEX_PATH'))
  const status: AgentStatus = { name: 'codex', installed: false, version: null, loggedIn: null, authMethod: null, mock: false, message: null }
  try {
    status.version = (await execCli(cmd, ['--version'])).stdout.trim() || null
    status.installed = true
  } catch {
    status.message = 'Codex is not installed or not on your PATH. Install it (npm i -g @openai/codex), then reload hackmate.'
    return status
  }
  try {
    // `codex login status` exits 0 when logged in and says how ("ChatGPT" or "API key").
    const { stdout, stderr } = await execCli(cmd, ['login', 'status'])
    status.loggedIn = true
    const how = `${stdout}\n${stderr}`
    status.authMethod = /chatgpt/i.test(how) ? 'chatgpt' : /api key/i.test(how) ? 'api_key' : null
  } catch (e) {
    const code = (e as { code?: unknown }).code
    status.loggedIn = typeof code === 'number' ? false : null
  }
  if (status.loggedIn === false) status.message = 'Codex is not logged in. Run `codex login` in a terminal, then reload.'
  return status
}
