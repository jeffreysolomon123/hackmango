// Claude Code adapter (spec §5). Flags verified against claude 2.1.326 (`claude --help`):
//   -p --output-format stream-json --verbose     headless, one JSON object per line
//   --model <alias|id>                           model tier
//   --tools <list>                               the ONLY built-in tools that exist for the session
//   --allowedTools <list>                        the same list, pre-approved
//   --permission-mode dontAsk                    anything not allowed is denied, never prompted
//   --no-session-persistence                     don't fill the user's /resume list with pipeline calls
// The prompt goes on stdin. No bypass flag is ever passed (checked in buildClaudeArgs).

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { TokenUsage } from '../../shared/tokens.ts'
import { streamProcess } from './process.ts'
import { classifyFailure, summarizeToolInput, summarizeToolResult } from './sanitize.ts'
import {
  AgentCallError,
  assertSafeTools,
  FORBIDDEN_FLAGS,
  type AgentAdapter,
  type AgentEvent,
  type AgentRunOptions,
  type AgentStatus,
} from './types.ts'

const execFileP = promisify(execFile)

export function buildClaudeArgs(opts: Pick<AgentRunOptions, 'model' | 'allowedTools' | 'access'>): string[] {
  assertSafeTools(opts.allowedTools, opts.access)
  const tools = opts.allowedTools.join(',')
  const args = ['-p', '--output-format', 'stream-json', '--verbose']
  if (opts.model) {
    if (!/^[\w.:-]+$/.test(opts.model)) throw new AgentCallError('other', `Invalid model name: ${opts.model}`)
    args.push('--model', opts.model)
  }
  // `--tools ""` means no tools at all (used by stages that need no web access).
  args.push('--tools', tools)
  if (tools) args.push('--allowedTools', tools)
  // Research calls never use the user's MCP servers, so don't load them (and their instructions) every time.
  if ((opts.access ?? 'research') === 'research') args.push('--strict-mcp-config')
  args.push('--permission-mode', 'dontAsk', '--no-session-persistence')
  for (const f of FORBIDDEN_FLAGS)
    if (args.some((a) => a.includes(f))) throw new AgentCallError('other', `Refusing to pass ${f} to an agent.`)
  return args
}

/** A tool result's text: a plain string, or the text parts of a content array. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((c) => (c && typeof c === 'object' && typeof (c as { text?: unknown }).text === 'string' ? (c as { text: string }).text : '')).join('\n')
}

/**
 * Maps one stream-json line to zero or more normalized events. Unknown lines are ignored.
 * `detail` adds each tool call's id and input, and each result's text (Build step only).
 */
/** The result line's `usage` block; undefined when it is missing. */
export function parseUsage(u: unknown): TokenUsage | undefined {
  if (!u || typeof u !== 'object') return undefined
  const o = u as Record<string, unknown>
  const n = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : 0)
  const usage = { input: n('input_tokens'), output: n('output_tokens'), cacheRead: n('cache_read_input_tokens'), cacheWrite: n('cache_creation_input_tokens') }
  return usage.input + usage.output + usage.cacheRead + usage.cacheWrite > 0 ? usage : undefined
}

export function parseClaudeLine(line: string, toolNames = new Map<string, string>(), detail = false): AgentEvent[] {
  let j: Record<string, any>
  try {
    j = JSON.parse(line)
  } catch {
    return []
  }
  switch (j.type) {
    case 'system':
      return j.subtype === 'init'
        ? [{ type: 'init', sessionId: j.session_id ?? null, model: j.model ?? null, tools: Array.isArray(j.tools) ? j.tools : [] }]
        : []
    case 'assistant': {
      const out: AgentEvent[] = []
      for (const c of j.message?.content ?? []) {
        if (c.type === 'text' && c.text) out.push({ type: 'text', text: c.text })
        if (c.type === 'tool_use') {
          toolNames.set(c.id, c.name)
          const e: AgentEvent = { type: 'tool_use', tool: String(c.name), summary: summarizeToolInput(c.name, c.input) }
          if (detail) Object.assign(e, { id: String(c.id), input: c.input && typeof c.input === 'object' ? c.input : {} })
          out.push(e)
        }
      }
      return out
    }
    case 'user': {
      const out: AgentEvent[] = []
      for (const c of j.message?.content ?? [])
        if (c.type === 'tool_result') {
          const e: AgentEvent = { type: 'tool_result', isError: !!c.is_error, summary: summarizeToolResult(c.content) }
          if (detail) Object.assign(e, { id: String(c.tool_use_id ?? ''), text: resultText(c.content) })
          out.push(e)
        }
      return out
    }
    case 'rate_limit_event': {
      const info = j.rate_limit_info ?? {}
      const window = info.rateLimitType && info.unifiedWindows?.[info.rateLimitType]
      return [
        {
          type: 'rate_limit',
          status: String(info.status ?? 'unknown'),
          utilization: typeof window?.utilization === 'number' ? window.utilization : null,
          resetsAt: typeof info.resetsAt === 'number' ? info.resetsAt : null,
        },
      ]
    }
    case 'result':
      return [
        {
          type: 'result',
          text: typeof j.result === 'string' ? j.result : '',
          sessionId: j.session_id ?? null,
          isError: !!j.is_error,
          durationMs: Number(j.duration_ms) || 0,
          costUsd: typeof j.total_cost_usd === 'number' ? j.total_cost_usd : null,
          usage: parseUsage(j.usage),
        },
      ]
    default:
      return []
  }
}

export type ClaudeCommand = { command: string; prefixArgs: string[]; shell: boolean }

/**
 * Finds the claude executable. Native installs are claude.exe (spawned directly);
 * npm installs on Windows are claude.cmd, which needs a shell. Our args contain no
 * spaces or quotes, so that is safe. CLAUDE_PATH overrides.
 */
export async function resolveClaudeCommand(): Promise<ClaudeCommand> {
  if (process.env.CLAUDE_PATH) return { command: process.env.CLAUDE_PATH, prefixArgs: [], shell: /\.(cmd|bat)$/i.test(process.env.CLAUDE_PATH) }
  if (process.platform !== 'win32') return { command: 'claude', prefixArgs: [], shell: false }
  try {
    const { stdout } = await execFileP('where', ['claude'], { windowsHide: true })
    const hits = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    const exe = hits.find((h) => /\.exe$/i.test(h))
    if (exe) return { command: exe, prefixArgs: [], shell: false }
    if (hits[0]) return { command: hits[0], prefixArgs: [], shell: true }
  } catch {
    /* not on PATH */
  }
  return { command: 'claude', prefixArgs: [], shell: false }
}

export class ClaudeCodeAdapter implements AgentAdapter {
  readonly name = 'claude-code' as const
  private cmd: Promise<ClaudeCommand> | null = null
  private readonly override: ClaudeCommand | undefined

  /** `command` lets tests run a fake CLI in place of claude. */
  constructor(opts: { command?: ClaudeCommand } = {}) {
    this.override = opts.command
  }

  private command() {
    if (this.override) return Promise.resolve(this.override)
    return (this.cmd ??= resolveClaudeCommand())
  }

  async *run(opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    const args = buildClaudeArgs(opts)
    const cmd = await this.command()
    const toolNames = new Map<string, string>()
    let result: Extract<AgentEvent, { type: 'result' }> | null = null
    let limited: Extract<AgentEvent, { type: 'rate_limit' }> | null = null

    for await (const item of streamProcess(cmd.command, [...cmd.prefixArgs, ...args], {
      cwd: opts.cwd,
      input: opts.prompt,
      timeoutMs: opts.timeoutMs,
      signal: opts.signal,
      shell: cmd.shell,
    })) {
      if (item.kind === 'line') {
        for (const e of parseClaudeLine(item.line, toolNames, opts.access === 'build')) {
          if (e.type === 'result') result = e
          else if (e.type === 'rate_limit' && e.status !== 'allowed' && e.status !== 'allowed_warning') limited = e
          else yield e
        }
        continue
      }

      // Process ended.
      if (item.reason === 'cancelled') return yield { type: 'error', kind: 'cancelled', message: 'Cancelled.' }
      if (item.reason === 'timeout')
        return yield { type: 'error', kind: 'timeout', message: `No answer within ${Math.round(opts.timeoutMs / 1000)}s.` }
      if (item.reason === 'spawn_error')
        return yield {
          type: 'error',
          kind: 'not_installed',
          message: 'Could not start Claude Code. Is it installed and on your PATH?',
        }
      if (limited)
        return yield {
          type: 'error',
          kind: 'quota',
          message: `Claude usage limit reached${limited.resetsAt ? `; resets ${new Date(limited.resetsAt * 1000).toLocaleString()}` : ''}.`,
        }
      if (result && !result.isError) return yield result
      const text = `${result?.text ?? ''}\n${item.stderr}`
      const kind = classifyFailure(text) ?? 'crash'
      const detail = (result?.text || item.stderr).trim().split('\n').slice(-3).join(' ').slice(0, 300)
      return yield { type: 'error', kind, message: detail || `Claude Code exited with code ${item.code}.` }
    }
  }
}

/** Installed? Version? Logged in? (spec §5). Never returns account details such as email. */
export async function claudeStatus(command?: ClaudeCommand): Promise<AgentStatus> {
  const cmd = command ?? (await resolveClaudeCommand())
  const exec = (args: string[]) =>
    execFileP(cmd.command, [...cmd.prefixArgs, ...args], { timeout: 15_000, windowsHide: true, shell: cmd.shell })
  const status: AgentStatus = {
    name: 'claude-code',
    installed: false,
    version: null,
    loggedIn: null,
    authMethod: null,
    mock: false,
    message: null,
  }
  try {
    status.version = (await exec(['--version'])).stdout.trim() || null
    status.installed = true
  } catch {
    status.message = 'Claude Code is not installed or not on your PATH. Install it, then reload hackmate.'
    return status
  }
  try {
    const { stdout } = await exec(['auth', 'status', '--json'])
    const j = JSON.parse(stdout)
    status.loggedIn = !!j.loggedIn
    status.authMethod = typeof j.authMethod === 'string' ? j.authMethod : null
  } catch (e) {
    // `auth status` exits non-zero when logged out; its stdout may still be JSON.
    const out = (e as { stdout?: string }).stdout
    try {
      status.loggedIn = !!JSON.parse(out ?? '').loggedIn
    } catch {
      status.loggedIn = null
    }
  }
  if (status.loggedIn === false) status.message = 'Claude Code is not logged in. Run `claude` in a terminal and log in, then reload.'
  return status
}
