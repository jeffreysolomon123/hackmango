import { describe, expect, it } from 'vitest'
import { AgentRunner } from './runner.ts'
import { AgentCallError, type AgentAdapter, type AgentEvent, type AgentRunOptions } from './types.ts'

/** An adapter that records how many runs overlap and can hang until aborted. */
class CountingAdapter implements AgentAdapter {
  readonly name = 'mock' as const
  running = 0
  maxRunning = 0
  started = 0

  async *run(opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    this.started++
    this.running++
    this.maxRunning = Math.max(this.maxRunning, this.running)
    try {
      const ms = opts.prompt === 'hang' ? 60_000 : 40
      const aborted = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), ms)
        opts.signal.addEventListener('abort', () => (clearTimeout(t), resolve(true)), { once: true })
      })
      if (aborted) return yield { type: 'error', kind: 'cancelled', message: 'Cancelled.' }
      yield { type: 'result', text: 'done', sessionId: null, isError: false, durationMs: ms, costUsd: null }
    } finally {
      this.running--
    }
  }
}

const call = (runner: AgentRunner, prompt = 'go', signal = new AbortController().signal) =>
  runner.call({ prompt, cwd: '.', allowedTools: [], timeoutMs: 120_000, signal })

describe('AgentRunner', () => {
  it('never runs more processes than the limit', async () => {
    const adapter = new CountingAdapter()
    const runner = new AgentRunner(adapter, 3)
    await Promise.all(Array.from({ length: 10 }, () => call(runner)))
    expect(adapter.started).toBe(10)
    expect(adapter.maxRunning).toBe(3)
  })

  it('the limit can change at runtime', async () => {
    const adapter = new CountingAdapter()
    const runner = new AgentRunner(adapter, 3)
    runner.setConcurrency(1)
    await Promise.all(Array.from({ length: 4 }, () => call(runner)))
    expect(adapter.maxRunning).toBe(1)
  })

  it('cancelAll aborts running calls and drops queued ones', async () => {
    const adapter = new CountingAdapter()
    const runner = new AgentRunner(adapter, 2)
    const calls = Array.from({ length: 5 }, () => call(runner, 'hang').catch((e) => e))
    await new Promise((r) => setTimeout(r, 50))
    expect(runner.stats).toMatchObject({ active: 2, queued: 3 })
    runner.cancelAll()
    const settled = await Promise.race([
      Promise.all(calls.slice(0, 2)),
      new Promise((_, reject) => setTimeout(() => reject(new Error('running calls were not cancelled')), 2000)),
    ])
    for (const e of settled as unknown[]) expect((e as AgentCallError).kind).toBe('cancelled')
    expect(adapter.started).toBe(2) // the 3 queued calls never started
  })

  it('a caller signal that is already aborted never starts a process', async () => {
    const adapter = new CountingAdapter()
    const runner = new AgentRunner(adapter)
    const ctrl = new AbortController()
    ctrl.abort()
    await expect(call(runner, 'go', ctrl.signal)).rejects.toMatchObject({ kind: 'cancelled' })
    expect(adapter.started).toBe(0)
  })
})
