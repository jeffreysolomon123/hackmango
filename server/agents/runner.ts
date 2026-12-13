// Runs agent calls through one global concurrency limit (spec §5, default 3
// processes at once) and can cancel every call in flight.

import pLimit from 'p-limit'
import type { TokenUsage } from '../../shared/tokens.ts'
import { AgentCallError, type AgentAdapter, type AgentEvent, type AgentRunOptions } from './types.ts'

export type CallResult = {
  text: string
  sessionId: string | null
  durationMs: number
  costUsd: number | null
  usage: TokenUsage | null
  tools: string[]
}

/** Called after every agent process that reported its token use. */
export type UsageListener = (tag: string, usage: TokenUsage, agent: AgentAdapter['name']) => void

export class AgentRunner {
  /** Swapped when the user picks another agent; calls already running keep theirs. */
  adapter: AgentAdapter
  private limit: ReturnType<typeof pLimit>
  private readonly active = new Set<AbortController>()
  private readonly usageListeners = new Set<UsageListener>()

  constructor(adapter: AgentAdapter, concurrency = 3) {
    this.adapter = adapter
    this.limit = pLimit(concurrency)
  }

  get stats() {
    return { active: this.limit.activeCount, queued: this.limit.pendingCount, concurrency: this.limit.concurrency }
  }

  onUsage(fn: UsageListener) {
    this.usageListeners.add(fn)
    return () => this.usageListeners.delete(fn)
  }

  setConcurrency(n: number) {
    this.limit.concurrency = n
  }

  /**
   * One agent process. Waits for a free slot, streams events to `onEvent`, and
   * resolves with the final result or rejects with AgentCallError.
   */
  call(opts: AgentRunOptions, onEvent?: (e: AgentEvent) => void): Promise<CallResult> {
    return this.limit(async () => {
      if (opts.signal.aborted) throw new AgentCallError('cancelled', 'Cancelled.')
      const ctrl = new AbortController()
      this.active.add(ctrl)
      const signal = AbortSignal.any([opts.signal, ctrl.signal])
      const tools: string[] = []
      const adapter = this.adapter // a switch mid-call must not change who answers
      try {
        for await (const e of adapter.run({ ...opts, signal })) {
          if (e.type === 'tool_use') tools.push(e.tool)
          onEvent?.(e)
          if (e.type === 'error') throw new AgentCallError(e.kind, e.message)
          if (e.type === 'result') {
            const usage = e.usage ?? null
            if (usage) for (const fn of this.usageListeners) fn(opts.tag ?? 'unknown', usage, adapter.name)
            return { text: e.text, sessionId: e.sessionId, durationMs: e.durationMs, costUsd: e.costUsd, usage, tools }
          }
        }
        throw new AgentCallError('crash', 'The agent ended without a result.')
      } catch (e) {
        if (e instanceof AgentCallError) throw e
        throw new AgentCallError('crash', (e as Error).message)
      } finally {
        this.active.delete(ctrl)
      }
    })
  }

  /** Kills every running agent process and drops queued calls. */
  cancelAll() {
    this.limit.clearQueue()
    for (const c of this.active) c.abort()
  }
}
