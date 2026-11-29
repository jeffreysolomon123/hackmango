// Agent adapter layer (spec §5). Every adapter turns its CLI's output into the
// same normalized event stream; the last event is `result` (or `error`).

export type AgentName = 'claude-code' | 'codex' | 'mock'

export type AgentErrorKind = 'timeout' | 'crash' | 'quota' | 'auth' | 'cancelled' | 'not_installed' | 'other'

export type AgentEvent =
  | { type: 'init'; sessionId: string | null; model: string | null; tools: string[] }
  | { type: 'text'; text: string }
  | { type: 'tool_use'; tool: string; summary: string }
  | { type: 'tool_result'; isError: boolean; summary: string }
  | { type: 'rate_limit'; status: string; utilization: number | null; resetsAt: number | null }
  | { type: 'result'; text: string; sessionId: string | null; isError: boolean; durationMs: number; costUsd: number | null }
  | { type: 'error'; kind: AgentErrorKind; message: string }

export type AgentRunOptions = {
  prompt: string
  cwd: string // project folder
  model?: string // alias or id
  allowedTools: string[] // e.g. ["WebSearch", "WebFetch", "Read"]
  timeoutMs: number
  signal: AbortSignal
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

export function assertSafeTools(tools: string[]) {
  const bad = tools.filter((t) => !ALLOWED_TOOLS.has(t))
  if (bad.length) throw new AgentCallError('other', `Refusing to give an agent these tools: ${bad.join(', ')}`)
}

/** Flags that must never reach an agent process (spec §2, §13). */
export const FORBIDDEN_FLAGS = ['--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', 'bypassPermissions']
