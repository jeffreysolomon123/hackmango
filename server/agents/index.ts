// Picks the adapter and exposes its status. MOCK_AGENT=1 (or `--mock`) uses the mock.
// The real agent (Claude Code, Codex or Antigravity) follows config.defaultAgent and
// can be switched at runtime from Settings.

import type { AppConfig } from '../config.ts'
import { blueprintResponders } from '../blueprint/mock.ts'
import { buildResponders } from '../build/mock.ts'
import { deckResponders } from '../deck/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { AntigravityAdapter, antigravityStatus } from './antigravity.ts'
import { ClaudeCodeAdapter, claudeStatus } from './claude-code.ts'
import { CodexAdapter, codexStatus } from './codex.ts'
import { TokenLedger } from './ledger.ts'
import { MockAdapter } from './mock.ts'
import { AgentRunner } from './runner.ts'
import type { AgentAdapter, AgentStatus, RealAgentName } from './types.ts'

export const mockRequested = () => process.env.MOCK_AGENT === '1' || process.argv.includes('--mock')

export function createAdapter(config: Pick<AppConfig, 'defaultAgent'> & Partial<Pick<AppConfig, 'agentModels'>>, mock = mockRequested()): AgentAdapter {
  if (mock) return new MockAdapter({ responders: { ...mockResponders, ...blueprintResponders, ...buildResponders, ...deckResponders } })
  if (config.defaultAgent === 'codex') return new CodexAdapter({ models: config.agentModels?.codex })
  if (config.defaultAgent === 'antigravity') return new AntigravityAdapter({ models: config.agentModels?.antigravity })
  return new ClaudeCodeAdapter()
}

const STATUS_TTL_MS = 30_000

/** Owns the adapter, the global runner, and a cached status for the sidebar pill. */
export class AgentService {
  readonly runner: AgentRunner
  readonly ledger: TokenLedger
  private cached: { at: number; status: AgentStatus } | null = null
  private readonly statusFn: (() => Promise<AgentStatus>) | null
  /** An injected adapter (tests) or the mock stays put when the user picks an agent. */
  private readonly fixed: boolean

  /** `ledgerDir` is where tokens.json lives; null keeps measurements in memory. */
  constructor(adapter: AgentAdapter, concurrency: number, statusFn?: () => Promise<AgentStatus>, ledgerDir: string | null = null, fixed = false) {
    this.runner = new AgentRunner(adapter, concurrency)
    this.statusFn = statusFn ?? null
    this.fixed = fixed || adapter.name === 'mock'
    this.ledger = new TokenLedger(ledgerDir)
    // Measurements are kept per agent: the adapter that made the call.
    this.runner.onUsage((tag, usage, agent) => void this.ledger.record(agent, tag, usage))
  }

  get adapter(): AgentAdapter {
    return this.runner.adapter
  }

  /** Switches the agent for calls started from now on. No-op for the mock or an injected adapter. */
  select(config: Pick<AppConfig, 'defaultAgent' | 'agentModels'>) {
    if (this.fixed) return
    this.runner.adapter = createAdapter(config, false)
    this.cached = null
  }

  async status(force = false): Promise<AgentStatus> {
    if (!force && this.cached && Date.now() - this.cached.at < STATUS_TTL_MS) return this.cached.status
    const status = await (this.statusFn ?? (() => defaultStatus(this.adapter)))()
    this.cached = { at: Date.now(), status }
    return status
  }
}

export function statusOf(name: RealAgentName): Promise<AgentStatus> {
  if (name === 'codex') return codexStatus()
  if (name === 'antigravity') return antigravityStatus()
  return claudeStatus()
}

async function defaultStatus(adapter: AgentAdapter): Promise<AgentStatus> {
  if (adapter.name === 'mock')
    return { name: 'mock', installed: true, version: 'mock', loggedIn: true, authMethod: null, mock: true, message: null }
  return statusOf(adapter.name)
}
