// Mock adapter (spec §5): canned outputs from server/finder/fixtures/ per stage,
// with fake tool events and small random delays. Good enough to demo the whole
// flow at zero token cost, and scriptable so tests can force failures.

import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertSafeTools, type AgentAdapter, type AgentEvent, type AgentRunOptions } from './types.ts'

export const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'finder', 'fixtures')

/** What a scripted call does instead of answering normally. */
export type MockBehavior = 'ok' | 'bad-json' | 'invalid-schema' | 'no-block' | 'crash' | 'hang' | 'quota' | 'auth'

/** `input` and `result` are only streamed to calls with access 'build'. */
export type MockFixture = { tools: { tool: string; summary: string; input?: Record<string, unknown>; result?: string }[]; output: unknown }

/** Computes an output from the prompt, for steps whose answer depends on their input (judge, novelty…). Return undefined to use the fixture. */
export type MockResponder = (ctx: { prompt: string; tag: string; part: string }) => unknown

export type MockOptions = {
  fixturesDir?: string
  /** [min, max] ms between streamed events. Tests pass [0, 0]. */
  delayMs?: [number, number]
  /** Per tag (exact, e.g. "lens:pain") or tag prefix (e.g. "lens"): behaviours consumed one per call. */
  script?: Record<string, MockBehavior[]>
  responders?: Record<string, MockResponder>
}

export type MockCall = { tag: string; prompt: string; model: string | undefined; allowedTools: string[]; behavior: MockBehavior }

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal.aborted) return resolve()
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true })
  })

/** "lens:pain" -> ["lens-pain", "lens"]; "novelty:C-A-01" -> ["novelty-C-A-01", "novelty"]. */
function fixtureNames(tag: string) {
  const [head, ...rest] = tag.split(':')
  const part = rest.join(':')
  return { names: part ? [`${head}-${part}`, head] : [head], head, part }
}

export class MockAdapter implements AgentAdapter {
  readonly name = 'mock' as const
  readonly calls: MockCall[] = []
  private readonly dir: string
  private readonly delay: [number, number]
  private readonly script: Record<string, MockBehavior[]>
  private readonly responders: Record<string, MockResponder>
  private readonly cache = new Map<string, string | null>()

  constructor(opts: MockOptions = {}) {
    this.dir = opts.fixturesDir ?? FIXTURES_DIR
    this.delay = opts.delayMs ?? [80, 260]
    this.script = structuredClone(opts.script ?? {})
    this.responders = opts.responders ?? {}
  }

  private async readFixtureText(name: string) {
    if (!this.cache.has(name)) {
      try {
        this.cache.set(name, await readFile(join(this.dir, `${name}.json`), 'utf8'))
      } catch {
        this.cache.set(name, null)
      }
    }
    return this.cache.get(name) ?? null
  }

  /** Fixture for a tag, with {{part}} replaced by the part after the colon. */
  async fixture(tag: string): Promise<MockFixture> {
    const { names, part } = fixtureNames(tag)
    for (const n of names) {
      const text = await this.readFixtureText(n)
      if (text !== null) return JSON.parse(text.replaceAll('{{part}}', part)) as MockFixture
    }
    throw new Error(`No mock fixture for "${tag}" (looked for ${names.map((n) => n + '.json').join(', ')})`)
  }

  private nextBehavior(tag: string): MockBehavior {
    const { head } = fixtureNames(tag)
    const queue = this.script[tag]?.length ? this.script[tag] : this.script[head]
    return queue?.shift() ?? 'ok'
  }

  private pause(signal: AbortSignal) {
    const [lo, hi] = this.delay
    return sleep(lo + Math.random() * (hi - lo), signal)
  }

  async *run(opts: AgentRunOptions): AsyncIterable<AgentEvent> {
    assertSafeTools(opts.allowedTools, opts.access)
    const detail = opts.access === 'build'
    const tag = opts.tag ?? 'unknown'
    const behavior = this.nextBehavior(tag)
    this.calls.push({ tag, prompt: opts.prompt, model: opts.model, allowedTools: opts.allowedTools, behavior })
    const started = Date.now()
    const sessionId = `mock-${Math.random().toString(16).slice(2, 10)}`
    const cancelled = (): AgentEvent => ({ type: 'error', kind: 'cancelled', message: 'Cancelled.' })

    yield { type: 'init', sessionId, model: opts.model ?? 'mock', tools: opts.allowedTools }

    if (behavior === 'hang') {
      // Never answers; ends only through the caller's timeout or cancel.
      const timedOut = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(true), opts.timeoutMs)
        opts.signal.addEventListener('abort', () => (clearTimeout(t), resolve(false)), { once: true })
      })
      return yield timedOut ? { type: 'error', kind: 'timeout', message: `No answer within ${opts.timeoutMs}ms.` } : cancelled()
    }
    if (behavior === 'crash') return yield { type: 'error', kind: 'crash', message: 'mock: process exited with code 1' }
    if (behavior === 'quota') return yield { type: 'error', kind: 'quota', message: 'mock: usage limit reached' }
    if (behavior === 'auth') return yield { type: 'error', kind: 'auth', message: 'mock: not logged in' }

    const { head, part } = fixtureNames(tag)
    // A responder can compute the answer from the prompt; returning undefined falls back to the fixture.
    const responder = this.responders[tag] ?? this.responders[head]
    const computed = responder?.({ prompt: opts.prompt, tag, part })
    const fixture: MockFixture =
      computed === undefined ? await this.fixture(tag) : { tools: (await this.fixture(tag).catch(() => null))?.tools ?? [], output: computed }

    // Only stream tools this call was actually given.
    let n = 0
    for (const t of fixture.tools.filter((t) => opts.allowedTools.includes(t.tool))) {
      const id = `mock-tool-${++n}`
      await this.pause(opts.signal)
      if (opts.signal.aborted) return yield cancelled()
      yield { type: 'tool_use', tool: t.tool, summary: t.summary, ...(detail ? { id, input: t.input ?? {} } : null) }
      await this.pause(opts.signal)
      if (opts.signal.aborted) return yield cancelled()
      yield {
        type: 'tool_result',
        isError: false,
        summary: `${(800 + Math.floor(Math.random() * 9000)).toLocaleString('en-US')} chars`,
        ...(detail ? { id, text: t.result ?? '' } : null),
      }
    }
    await this.pause(opts.signal)
    if (opts.signal.aborted) return yield cancelled()

    const json = JSON.stringify(fixture.output, null, 2)
    const text =
      behavior === 'bad-json'
        ? 'Here is the result.\n```json\n' + json.slice(0, Math.floor(json.length / 2)) + '\n```'
        : behavior === 'invalid-schema'
          ? 'Here is the result.\n```json\n{"unexpected": true}\n```'
          : behavior === 'no-block'
            ? 'I looked into it and found several relevant threads, summarised above.'
            : `Here is the result.\n\`\`\`json\n${json}\n\`\`\``

    yield { type: 'text', text }
    yield { type: 'result', text, sessionId, isError: false, durationMs: Date.now() - started, costUsd: 0 }
  }
}
