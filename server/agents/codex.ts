// Codex adapter: interface only for now (spec §1 non-goals, §5).

import type { AgentAdapter, AgentEvent, AgentRunOptions, AgentStatus } from './types.ts'

export class CodexAdapter implements AgentAdapter {
  readonly name = 'codex' as const

  // eslint-disable-next-line require-yield
  async *run(_opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    throw new Error('not implemented')
  }
}

export function codexStatus(): AgentStatus {
  return {
    name: 'codex',
    installed: false,
    version: null,
    loggedIn: null,
    authMethod: null,
    mock: false,
    message: 'Codex support is not built yet. Use Claude Code for the Finder.',
  }
}
