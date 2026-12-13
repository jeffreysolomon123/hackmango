// Antigravity CLI adapter (spec §5). Runs
//   agy --input-format stream-json --output-format stream-json [--model <slug>] --mode <m> [--sandbox]
// with the prompt as one stdin line {"event":"user","message":{"content":…}}; closing
// stdin ends the session after the turn. NDJSON events, keyed by `event`:
//   init        {conversation_id, init: {cwd, tools, permission_mode, model?}}
//   step_update {step_update: {step_index, state ACTIVE|DONE, step_type, text_delta?, tool_name?, tool_info?}}
//   result      {result: {status, response, error?, usage: {input_tokens, output_tokens,
//                thinking_tokens, cache_read_tokens, total_tokens}}}
//
// Antigravity has no per-call tool list and no enforced read-only mode. Research calls
// run in plan mode (read-only investigation) inside its terminal sandbox, and headless
// runs deny any action that needs approval. As a backstop the adapter stops the run if
// a research call writes a file or runs a command. Build runs in auto mode.
// No bypass flag is ever passed.
//
// Written from the documented headless format; not yet run against a real install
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

export function buildAgyArgs(opts: Pick<AgentRunOptions, 'model' | 'allowedTools' | 'access'>, tiers: TierModels = NO_MODELS): string[] {
  assertSafeTools(opts.allowedTools, opts.access)
  const build = opts.access === 'build'
  const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands']
  const model = mapModel(opts.model, tiers)
  if (model) args.push('--model', model)
  args.push('--mode', build ? 'auto' : 'plan')
  if (!build) args.push('--sandbox')
  for (const f of FORBIDDEN_FLAGS)
    if (args.some((a) => a.includes(f))) throw new AgentCallError('other', `Refusing to pass ${f} to an agent.`)
  return args
}

/** The one stdin line that carries the prompt. */
export const agyInput = (prompt: string) => JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n'

/** Antigravity tool names -> the names the rest of hackmate uses. Unknown names pass through. */
export function agyToolName(name: string): string {
  const n = name.toLowerCase()
  if (n === 'run_command' || n.includes('command')) return 'Bash'
  if (/write_to_file|write_file|create_file/.test(n)) return 'Write'
  if (/replace|edit/.test(n)) return 'Edit'
  if (/view_file|read_file/.test(n)) return 'Read'
  if (/search_web|web_search/.test(n)) return 'WebSearch'
  if (/read_url|fetch|url/.test(n)) return 'WebFetch'
  if (/grep|search/.test(n)) return 'Grep'
  if (/list_dir|find|glob/.test(n)) return 'Glob'
  return name
}

/** Tools that change things: never allowed in a research call. */
const CHANGES = new Set(['Bash', 'Write', 'Edit'])
const changes = (raw: string, mapped: string) => CHANGES.has(mapped) || /write|delete|move|remove|rename|replace/i.test(raw)

export type AgyRun = {
  sessionId: string | null
  text: string
  /** Partial text per agent_response step, from ACTIVE deltas. */
  partial: Map<number, string>
  result: { ok: boolean; text: string; error: string | null; usage: TokenUsage | null } | null
  /** Set when a research call tried to change something; the run is stopped. */
  violation: string | null
}

export const newAgyRun = (): AgyRun => ({ sessionId: null, text: '', partial: new Map(), result: null, violation: null })

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** total_tokens is input + output in the documented examples; cache reads come on top. */
export function agyUsage(u: unknown): TokenUsage | null {
  if (!u || typeof u !== 'object') return null
  const o = u as Record<string, unknown>
  const usage = { input: num(o.input_tokens), output: num(o.output_tokens), cacheRead: num(o.cache_read_tokens), cacheWrite: 0 }
  return usage.input + usage.output + usage.cacheRead > 0 ? usage : null
}

/** A tool's target for the feed: the first string parameter that looks like a path, command or query. */
function toolInput(mapped: string, params: Record<string, unknown>): { summary: string; input: Record<string, unknown> } {
  const entries = Object.entries(params).filter(([, v]) => typeof v === 'string') as [string, string][]
  const pick = (re: RegExp) => entries.find(([k]) => re.test(k))?.[1] ?? ''
  if (mapped === 'Bash') {
    const command = pick(/command/i) || entries[0]?.[1] || ''
    return { summary: command, input: { command } }
  }
  if (mapped === 'Write' || mapped === 'Edit' || mapped === 'Read') {
    const path = pick(/file|path|target/i)
    return { summary: path.split(/[\\/]/).pop() ?? path, input: { file_path: path } } // Build reads the file from disk
  }
  if (mapped === 'WebSearch') return { summary: pick(/query|q$/i), input: {} }
  if (mapped === 'WebFetch') return { summary: pick(/url/i), input: {} }
  return { summary: entries[0]?.[1] ?? '', input: {} }
}

/** Maps one NDJSON line to normalized events. `access` decides whether changes are allowed. */
export function parseAgyLine(line: string, run: AgyRun, access: AgentRunOptions['access'] = 'research'): AgentEvent[] {
  let j: Record<string, unknown>
  try {
    j = JSON.parse(line)
  } catch {
    return []
  }
  if (!j || typeof j !== 'object') return []
  const detail = access === 'build'
  switch (j.event) {
    case 'init': {
      const init = (j.init ?? {}) as Record<string, unknown>
      run.sessionId = str(j.conversation_id) || null
      return [{ type: 'init', sessionId: run.sessionId, model: str(init.model) || null, tools: Array.isArray(init.tools) ? init.tools.map(String) : [] }]
    }
    case 'step_update': {
      const s = (j.step_update ?? {}) as Record<string, unknown>
      const idx = num(s.step_index)
      if (s.step_type === 'agent_response') {
        const so_far = (run.partial.get(idx) ?? '') + str(s.text_delta)
        if (s.state !== 'DONE') {
          run.partial.set(idx, so_far)
          return []
        }
        run.partial.delete(idx)
        if (!so_far.trim()) return []
        run.text = so_far
        return [{ type: 'text', text: so_far }]
      }
      if (s.step_type === 'tool' && s.state === 'DONE') {
        const info = (s.tool_info ?? {}) as Record<string, unknown>
        const raw = str(s.tool_name) || str(info.name) || 'tool'
        const mapped = agyToolName(raw)
        const err = info.error as Record<string, unknown> | undefined
        // A denied attempt (it comes back with an error) is fine; one that ran is not.
        if (!detail && changes(raw, mapped) && !err) {
          run.violation = raw
          return []
        }
        const { summary, input } = toolInput(mapped, (info.parameters ?? {}) as Record<string, unknown>)
        const id = `agy-${idx}`
        const output = str(info.output) || str(err?.message)
        const use: AgentEvent = { type: 'tool_use', tool: mapped, summary: oneLine(summary) }
        const res: AgentEvent = { type: 'tool_result', isError: !!err, summary: `${output.length.toLocaleString('en-US')} chars` }
        if (detail) {
          Object.assign(use, { id, input })
          Object.assign(res, { id, text: output })
        }
        return [use, res]
      }
      return []
    }
    case 'result': {
      const r = (j.result ?? {}) as Record<string, unknown>
      const ok = r.status === 'SUCCESS'
      run.result = { ok, text: str(r.response) || run.text, error: str(r.error) || (ok ? null : `Antigravity ended with status ${str(r.status) || 'unknown'}.`), usage: agyUsage(r.usage) }
      return []
    }
    default:
      return []
  }
}

export class AntigravityAdapter implements AgentAdapter {
  readonly name = 'antigravity' as const
  private cmd: Promise<CliCommand> | null = null
  private readonly override: CliCommand | undefined
  private readonly tiers: TierModels

  /** `command` lets tests run a fake CLI; `models` maps the pipeline's tiers to Antigravity model slugs. */
  constructor(opts: { command?: CliCommand; models?: TierModels } = {}) {
    this.override = opts.command
    this.tiers = opts.models ?? NO_MODELS
  }

  private command() {
    if (this.override) return Promise.resolve(this.override)
    return (this.cmd ??= resolveCommand('agy', 'AGY_PATH'))
  }

  async *run(opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    const args = buildAgyArgs(opts, this.tiers)
    const cmd = await this.command()
    const run = newAgyRun()
    const started = Date.now()

    for await (const item of streamProcess(cmd.command, [...cmd.prefixArgs, ...args], {
      cwd: opts.cwd,
      input: agyInput(opts.prompt),
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      shell: cmd.shell,
    })) {
      if (item.kind === 'line') {
        yield* parseAgyLine(item.line, run, opts.access)
        // Returning ends the process stream, which kills the agent.
        if (run.violation)
          return yield { type: 'error', kind: 'other', message: `Stopped: Antigravity tried to use ${run.violation} in a read-only step.` }
        continue
      }
      if (item.reason === 'cancelled') return yield { type: 'error', kind: 'cancelled', message: 'Cancelled.' }
      if (item.reason === 'timeout') return yield { type: 'error', kind: 'timeout', message: `No answer within ${Math.round(opts.timeoutMs / 1000)}s.` }
      if (item.reason === 'spawn_error')
        return yield { type: 'error', kind: 'not_installed', message: 'Could not start the Antigravity CLI (agy). Is it installed and on your PATH?' }
      const r = run.result
      if (r?.ok) return yield { type: 'result', text: r.text, sessionId: run.sessionId, isError: false, durationMs: Date.now() - started, costUsd: null, usage: r.usage }
      // Exit code 3 is a spent quota.
      const text = `${r?.error ?? ''}\n${item.stderr}`
      const kind = item.code === 3 ? 'quota' : (classifyFailure(text) ?? 'crash')
      const detail = (r?.error || item.stderr).trim().split('\n').slice(-3).join(' ').slice(0, 300)
      return yield { type: 'error', kind, message: detail || `Antigravity exited with code ${item.code}.` }
    }
  }
}

/** Installed? Version? Logged in? Never returns account details. */
export async function antigravityStatus(command?: CliCommand): Promise<AgentStatus> {
  const cmd = command ?? (await resolveCommand('agy', 'AGY_PATH'))
  const status: AgentStatus = { name: 'antigravity', installed: false, version: null, loggedIn: null, authMethod: null, mock: false, message: null }
  try {
    status.version = (await execCli(cmd, ['--version'])).stdout.trim() || null
    status.installed = true
  } catch {
    status.message = 'The Antigravity CLI (agy) is not installed or not on your PATH. Install it, then reload hackmate.'
    return status
  }
  try {
    // Exits 0 when signed in, 1 when not.
    await execCli(cmd, ['login', '--status'])
    status.loggedIn = true
  } catch (e) {
    status.loggedIn = (e as { code?: unknown }).code === 1 ? false : null
  }
  if (status.loggedIn === false) status.message = 'Antigravity is not signed in. Run `agy login` in a terminal, then reload.'
  return status
}
