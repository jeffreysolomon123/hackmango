import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'
import {
  CandidatesOutput,
  DedupedOutput,
  FinalistsOutput,
  HackathonContext,
  JudgeOutput,
  LensOutput,
  NoveltyCheck,
  SearchSpaceOutput,
} from '../../shared/finder/schemas.ts'
import { startServer } from '../test-utils.ts'
import { MockAdapter } from './mock.ts'

const mock = new MockAdapter({ delayMs: [0, 0] })

const FIXTURES: [tag: string, schema: ZodType<unknown>][] = [
  ['context', HackathonContext],
  ['searchspace', SearchSpaceOutput],
  ['lens:pain', LensOutput],
  ['lens:sponsor', LensOutput],
  ['lens:saturation', LensOutput],
  ['lens:whynow', LensOutput],
  ['lens:insider', LensOutput],
  ['generate:A', CandidatesOutput],
  ['generate:B', CandidatesOutput],
  ['generate:C', CandidatesOutput],
  ['generate:D', CandidatesOutput], // fallback template
  ['dedupe', DedupedOutput],
  ['novelty:C-A-01', NoveltyCheck],
  ['judge:R1', JudgeOutput],
  ['finalize', FinalistsOutput],
]

describe('mock fixtures', () => {
  it.each(FIXTURES)('%s validates against its stage schema', async (tag, schema) => {
    const r = schema.safeParse((await mock.fixture(tag)).output)
    expect(r.success, r.success ? '' : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true)
  })

  it('every evidence id a candidate cites exists in some lens fixture', async () => {
    const ids = new Set<string>()
    for (const lens of ['pain', 'sponsor', 'saturation', 'whynow', 'insider'])
      for (const item of LensOutput.parse((await mock.fixture(`lens:${lens}`)).output).items) ids.add(item.id)
    for (const tag of ['generate:A', 'generate:B', 'generate:C', 'generate:E', 'dedupe'] as const) {
      const out = (await mock.fixture(tag)).output as { candidates: { id: string; evidenceIds: string[] }[] }
      for (const c of out.candidates) for (const e of c.evidenceIds) expect(ids.has(e), `${c.id} cites ${e}`).toBe(true)
    }
    const fin = FinalistsOutput.parse((await mock.fixture('finalize')).output)
    for (const f of fin.finalists) for (const e of f.topEvidenceIds) expect(ids.has(e), `${f.candidateId} cites ${e}`).toBe(true)
  })

  it('the fallback generator template gives unique ids per generator', async () => {
    const d = CandidatesOutput.parse((await mock.fixture('generate:D')).output)
    const e = CandidatesOutput.parse((await mock.fixture('generate:E')).output)
    expect(d.candidates[0].id).toBe('C-D-01')
    expect(e.candidates[0].id).toBe('C-E-01')
  })

  it('evidence ids are unique across lenses', async () => {
    const all: string[] = []
    for (const lens of ['pain', 'sponsor', 'saturation', 'whynow', 'insider'])
      all.push(...LensOutput.parse((await mock.fixture(`lens:${lens}`)).output).items.map((i) => i.id))
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('MockAdapter', () => {
  it('streams only the tools the call was given, then a result with a json block', async () => {
    const events = []
    for await (const e of mock.run({ prompt: 'p', cwd: '.', allowedTools: ['WebSearch'], timeoutMs: 1000, signal: new AbortController().signal, tag: 'lens:pain' }))
      events.push(e)
    const tools = events.filter((e) => e.type === 'tool_use').map((e) => (e as { tool: string }).tool)
    expect(tools.every((t) => t === 'WebSearch')).toBe(true)
    expect(tools.length).toBe(3)
    expect(events.at(-1)).toMatchObject({ type: 'result', text: expect.stringContaining('```json') })
  })

  it('refuses unsafe tools like the real adapter', async () => {
    const it = mock.run({ prompt: 'p', cwd: '.', allowedTools: ['Bash'], timeoutMs: 1000, signal: new AbortController().signal, tag: 'context' })
    await expect(it[Symbol.asyncIterator]().next()).rejects.toThrow(/Bash/)
  })
})

describe('GET /api/agent/status', () => {
  it('reports the mock agent', async () => {
    const s = await startServer({ agent: { adapter: new MockAdapter({ delayMs: [0, 0] }) } })
    const res = await s.call('GET', '/api/agent/status')
    expect(res.body).toMatchObject({ name: 'mock', installed: true, loggedIn: true, mock: true, message: null })
    expect(res.body.runner).toMatchObject({ active: 0, queued: 0 })
  })

  it('passes through a not-logged-in status with its fix-it message', async () => {
    const s = await startServer({
      agent: {
        adapter: new MockAdapter(),
        status: async () => ({
          name: 'claude-code',
          installed: true,
          version: '2.1.326',
          loggedIn: false,
          authMethod: null,
          mock: false,
          message: 'Claude Code is not logged in.',
        }),
      },
    })
    expect((await s.call('GET', '/api/agent/status')).body).toMatchObject({ loggedIn: false, message: expect.stringMatching(/not logged in/) })
  })
})
