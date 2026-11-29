// Picks the adapter and exposes its status. MOCK_AGENT=1 (or `--mock`) uses the mock.

import type { AppConfig } from '../config.ts'
import { blueprintResponders } from '../blueprint/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { ClaudeCodeAdapter, claudeStatus } from './claude-code.ts'
import { CodexAdapter, codexStatus } from './codex.ts'
import { MockAdapter } from './mock.ts'
import { AgentRunner } from './runner.ts'
import type { AgentAdapter, AgentStatus } from './types.ts'

export const mockRequested = () => process.env.MOCK_AGENT === '1' || process.argv.includes('--mock')

export function createAdapter(config: Pick<AppConfig, 'defaultAgent'>, mock = mockRequested()): AgentAdapter {
  if (mock) return new MockAdapter({ responders: { ...mockResponders, ...blueprintResponders } })
  return config.defaultAgent === 'codex' ? new CodexAdapter() : new ClaudeCodeAdapter()
}

const STATUS_TTL_MS = 30_000

/** Owns the adapter, the global runner, and a cached status for the sidebar pill. */
export class AgentService {
  readonly adapter: AgentAdapter
  readonly runner: AgentRunner
  private cached: { at: number; status: AgentStatus } | null = null
  private readonly statusFn: () => Promise<AgentStatus>

  constructor(adapter: AgentAdapter, concurrency: number, statusFn?: () => Promise<AgentStatus>) {
    this.adapter = adapter
    this.runner = new AgentRunner(adapter, concurrency)
    this.statusFn = statusFn ?? (() => defaultStatus(adapter))
  }

  async status(force = false): Promise<AgentStatus> {
    if (!force && this.cached && Date.now() - this.cached.at < STATUS_TTL_MS) return this.cached.status
    const status = await this.statusFn()
    this.cached = { at: Date.now(), status }
    return status
  }
}

async function defaultStatus(adapter: AgentAdapter): Promise<AgentStatus> {
  if (adapter.name === 'mock')
    return { name: 'mock', installed: true, version: 'mock', loggedIn: true, authMethod: null, mock: true, message: null }
  if (adapter.name === 'codex') return codexStatus()
  return claudeStatus()
}
