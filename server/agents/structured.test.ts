import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { MockAdapter, type MockBehavior } from './mock.ts'
import { AgentRunner } from './runner.ts'
import { runStructured, StructuredCallError, StructuredOutputError } from './structured.ts'

const Out = z.object({ answer: z.number() })

function setup(script: MockBehavior[] = []) {
  const adapter = new MockAdapter({ delayMs: [0, 0], script: { q: script }, responders: { q: () => ({ answer: 42 }) } })
  return { adapter, runner: new AgentRunner(adapter, 3) }
}

const opts = (runner: AgentRunner, extra: Partial<Parameters<typeof runStructured>[0]> = {}) => ({
  runner,
  schema: Out,
  prompt: 'What is the answer?',
  tag: 'q',
  cwd: process.cwd(),
  model: 'haiku',
  allowedTools: ['WebSearch'],
  timeoutMs: 300,
  signal: new AbortController().signal,
  ...extra,
})

describe('runStructured', () => {
  it('validates a good answer first time', async () => {
    const { runner, adapter } = setup()
    const r = await runStructured(opts(runner))
    expect(r.data).toEqual({ answer: 42 })
    expect(r.record).toMatchObject({ outcome: 'ok', processes: 1, tag: 'q', model: 'haiku' })
    expect(r.record.promptHash).toMatch(/^[0-9a-f]{12}$/)
    expect(adapter.calls).toHaveLength(1)
  })

  it('repairs once after malformed JSON, sending the problem back', async () => {
    const { runner, adapter } = setup(['bad-json'])
    const r = await runStructured(opts(runner))
    expect(r.record).toMatchObject({ outcome: 'repaired', processes: 2 })
    expect(adapter.calls[1].prompt).toContain('could not be used')
    expect(adapter.calls[1].prompt).toContain('not valid JSON')
    expect(adapter.calls[1].prompt).toContain('What is the answer?') // the original task is still there
  })

  it('repairs once after a schema mismatch, including the zod issue path', async () => {
    const { runner, adapter } = setup(['invalid-schema'])
    const r = await runStructured(opts(runner))
    expect(r.record.outcome).toBe('repaired')
    expect(adapter.calls[1].prompt).toMatch(/answer: /)
  })

  it('a repair of a full answer gets no tools, so it cannot repeat the research', async () => {
    const { runner, adapter } = setup(['ok'])
    const long = 'finding '.repeat(100)
    const call = runner.call.bind(runner)
    let first = true
    runner.call = async (o, on) => {
      const r = await call(o, on)
      if (!first) return r
      first = false
      return { ...r, text: long }
    }
    await runStructured({ ...opts(runner), allowedTools: ['WebSearch'] })
    expect(adapter.calls.map((c) => c.allowedTools)).toEqual([['WebSearch'], []])
  })

  it('fails after the second bad answer and keeps both raw outputs', async () => {
    const { runner } = setup(['no-block', 'invalid-schema'])
    const err = await runStructured(opts(runner)).catch((e) => e)
    expect(err).toBeInstanceOf(StructuredOutputError)
    expect(err.raw).toContain('attempt 1')
    expect(err.raw).toContain('"unexpected": true')
    expect(err.record).toMatchObject({ outcome: 'failed', processes: 2 })
  })

  it('retries once after a crash or timeout, then succeeds', async () => {
    const crash = setup(['crash'])
    expect((await runStructured(opts(crash.runner))).record).toMatchObject({ outcome: 'ok', processes: 2 })
    const hang = setup(['hang'])
    expect((await runStructured(opts(hang.runner))).record).toMatchObject({ outcome: 'ok', processes: 2 })
  })

  it('gives up after two timeouts', async () => {
    const { runner } = setup(['hang', 'hang'])
    const err = await runStructured(opts(runner)).catch((e) => e)
    expect(err).toBeInstanceOf(StructuredCallError)
    expect(err.kind).toBe('timeout')
    expect(err.record.processes).toBe(2)
  })

  it('never retries quota or auth failures', async () => {
    for (const kind of ['quota', 'auth'] as const) {
      const { runner, adapter } = setup([kind])
      const err = await runStructured(opts(runner)).catch((e) => e)
      expect(err.kind).toBe(kind)
      expect(adapter.calls).toHaveLength(1)
    }
  })

  it('cancels promptly and does not retry', async () => {
    const { runner, adapter } = setup(['hang'])
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 50)
    const err = await runStructured(opts(runner, { signal: ctrl.signal, timeoutMs: 60_000 })).catch((e) => e)
    expect(err.kind).toBe('cancelled')
    expect(adapter.calls).toHaveLength(1)
  })

  it('records tool usage and forwards events', async () => {
    const adapter = new MockAdapter({ delayMs: [0, 0] })
    const runner = new AgentRunner(adapter)
    const seen: string[] = []
    const r = await runStructured({
      ...opts(runner),
      schema: z.object({ lens: z.literal('pain') }).passthrough(),
      tag: 'lens:pain',
      allowedTools: ['WebSearch', 'WebFetch'],
      onEvent: (e) => seen.push(e.type),
    })
    expect(r.record.tools).toEqual(['WebFetch x2', 'WebSearch x3'])
    expect(seen.filter((t) => t === 'tool_use')).toHaveLength(5)
  })
})
