// Agent adapter layer (spec §5). Every adapter turns its CLI's output into the
// same normalized event stream; the last event is `result` (or `error`).

import type { TokenUsage } from '../../shared/tokens.ts'

export type AgentName = 'claude-code' | 'codex' | 'antigravity' | 'mock'

/** The agents a user can pick (everything but the mock). */
export const REAL_AGENTS = ['claude-code', 'codex', 'antigravity'] as const
export type RealAgentName = (typeof REAL_AGENTS)[number]

export type AgentErrorKind = 'timeout' | 'crash' | 'quota' | 'auth' | 'cancelled' | 'not_installed' | 'other'

export type AgentEvent =
  | { type: 'init'; sessionId: string | null; model: string | null; tools: string[] }
  | { type: 'text'; text: string }
  /** `id` and `input` are only set for calls with access 'build' (the Build screen shows what was written and run). */
  | { type: 'tool_use'; tool: string; summary: string; id?: string; input?: Record<string, unknown> }
  /** `id` and `text` (the tool's output) are only set for calls with access 'build'. */
  | { type: 'tool_result'; isError: boolean; summary: string; id?: string; text?: string }
  | { type: 'rate_limit'; status: string; utilization: number | null; resetsAt: number | null }
  | { type: 'result'; text: string; sessionId: string | null; isError: boolean; durationMs: number; costUsd: number | null; usage?: TokenUsage | null }
  | { type: 'error'; kind: AgentErrorKind; message: string }

export type AgentRunOptions = {
  prompt: string
  cwd: string // project folder
  model?: string // alias or id
  allowedTools: string[] // e.g. ["WebSearch", "WebFetch", "Read"]
  timeoutMs: number
  signal: AbortSignal
  /**
   * 'research' (default): read-only and web tools only. 'build': the coding agent of the
   * Build step, which may also write files and run commands in the project folder.
   */
  access?: AgentAccess
  /** Which pipeline step this is (e.g. "lens:pain"). Real adapters ignore it; the mock picks fixtures by it. */
  tag?: string
}

export interface AgentAdapter {
  name: AgentName
  run(opts: AgentRunOptions): AsyncIterable<AgentEvent>
}

export type AgentStatus = {
  name: AgentName
  installed: boolean
  version: string | null
  loggedIn: boolean | null // null = could not tell
  authMethod: string | null
  mock: boolean
  /** Human fix-it message when something is wrong; null when ready. */
  message: string | null
}

/** Thrown by the runner when a call ends in an error event. */
export class AgentCallError extends Error {
  readonly kind: AgentErrorKind
  constructor(kind: AgentErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

/**
 * Tools Finder agents may ever get (spec §2: read-only and web only).
 * Anything that writes files or runs commands is refused before a process starts.
 */
export const FINDER_TOOLS = ['WebSearch', 'WebFetch', 'Read'] as const
const ALLOWED_TOOLS = new Set<string>([...FINDER_TOOLS, 'Grep', 'Glob'])

/**
 * Tools of the Build step's coding agent: it writes the project and runs its commands.
 * Only the Build service asks for these, and only after the user starts a build.
 * Still no bypass flag: anything outside this list is denied, never prompted.
 */
export const BUILD_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'WebSearch', 'WebFetch'] as const
const ALLOWED_BUILD_TOOLS = new Set<string>(BUILD_TOOLS)

export type AgentAccess = 'research' | 'build'

export function assertSafeTools(tools: string[], access: AgentAccess = 'research') {
  const allowed = access === 'build' ? ALLOWED_BUILD_TOOLS : ALLOWED_TOOLS
  const bad = tools.filter((t) => !allowed.has(t))
  if (bad.length) throw new AgentCallError('other', `Refusing to give an agent these tools: ${bad.join(', ')}`)
}

/** Flags that must never reach an agent process (spec §2, §13). */
export const FORBIDDEN_FLAGS = [
  '--dangerously-skip-permissions', // Claude Code, Antigravity
  '--allow-dangerously-skip-permissions',
  'bypassPermissions',
  '--dangerously-bypass-approvals-and-sandbox', // Codex
  '--yolo',
  'danger-full-access',
  'always-proceed', // Antigravity's skip-permissions mode
]
