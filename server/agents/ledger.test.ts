import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AGENT_BASELINE_SCALE, BASELINE_TOKENS, formatTokens, kindOfTag, MIN_SAMPLES, project } from '../../shared/tokens.ts'
import { parseClaudeLine, parseUsage } from './claude-code.ts'
import { TokenLedger } from './ledger.ts'

const usage = (n: number) => ({ input: 0, output: 0, cacheRead: n, cacheWrite: 0 })

describe('token projections', () => {
  it('maps tags to kinds', () => {
    expect(kindOfTag('judge:R1:target-user:AB')).toBe('judge')
    expect(kindOfTag('blueprint:strategy')).toBe('blueprint')
    expect(kindOfTag('blueprint:chat')).toBe('chat')
    expect(kindOfTag('deck')).toBe('deck')
    expect(kindOfTag('unknown')).toBeNull()
  })

  it('uses baselines until a kind has enough measured calls', () => {
    const base = project([{ kind: 'deck', count: 2 }])
    expect(base.tokens).toBe(BASELINE_TOKENS.deck * 2)
    expect(base.measured).toBe(0)
    const few = project([{ kind: 'deck', count: 1 }], { deck: { calls: MIN_SAMPLES - 1, avgTokens: 5 } })
    expect(few.tokens).toBe(BASELINE_TOKENS.deck)
    const calibrated = project([{ kind: 'deck', count: 2 }, { kind: 'chat', count: 1 }], { deck: { calls: MIN_SAMPLES, avgTokens: 1000 } })
    expect(calibrated.tokens).toBe(2000 + BASELINE_TOKENS.chat)
    expect(calibrated.measured).toBeCloseTo(2000 / calibrated.tokens)
  })

  it('scales baselines for other agents', () => {
    expect(project([{ kind: 'deck', count: 1 }], {}, 'codex').tokens).toBe(Math.round(BASELINE_TOKENS.deck * AGENT_BASELINE_SCALE.codex))
  })

  it('formats token counts', () => {
    expect(formatTokens(950)).toBe('950')
    expect(formatTokens(1200)).toBe('1.2k')
    expect(formatTokens(45_400)).toBe('45k')
    expect(formatTokens(2_400_000)).toBe('2.4M')
  })
})

describe('parseUsage', () => {
  it('reads the result line usage block', () => {
    const line = JSON.stringify({
      type: 'result',
      result: 'ok',
      session_id: 's',
      duration_ms: 1,
      usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 300, cache_creation_input_tokens: 40 },
    })
    const [e] = parseClaudeLine(line)
    expect(e).toMatchObject({ type: 'result', usage: { input: 10, output: 20, cacheRead: 300, cacheWrite: 40 } })
  })
  it('ignores missing or empty usage', () => {
    expect(parseUsage(undefined)).toBeUndefined()
    expect(parseUsage({ input_tokens: 0 })).toBeUndefined()
  })
})

describe('TokenLedger', () => {
  let dir: string | null = null
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
    dir = null
  })

  it('averages per agent and kind, and persists across instances', async () => {
    dir = await mkdtemp(join(tmpdir(), 'hm-ledger-'))
    const a = new TokenLedger(dir)
    await a.record('claude-code', 'lens:pain', usage(100))
    await a.record('claude-code', 'lens:insider', usage(300))
    await a.record('claude-code', 'mystery', usage(50))
    await a.record('codex', 'lens:pain', usage(40))
    const s = await a.stats('claude-code')
    expect(s.rates.lens).toEqual({ calls: 2, avgTokens: 200 })
    expect(s.spent).toEqual({ session: 490, total: 490 })
    expect((await a.stats('codex')).rates.lens).toEqual({ calls: 1, avgTokens: 40 })
    expect((await a.stats('antigravity')).rates).toEqual({})

    await a.flush()
    const b = new TokenLedger(dir)
    const s2 = await b.stats('claude-code')
    expect(s2.rates.lens).toEqual({ calls: 2, avgTokens: 200 })
    expect(s2.spent).toEqual({ session: 0, total: 490 })
  })

  it('reads the first, Claude-only file format', async () => {
    dir = await mkdtemp(join(tmpdir(), 'hm-ledger-'))
    await writeFile(join(dir, 'tokens.json'), JSON.stringify({ kinds: { deck: { calls: 4, tokens: 400 } }, total: 400 }))
    const s = await new TokenLedger(dir).stats('claude-code')
    expect(s.rates.deck).toEqual({ calls: 4, avgTokens: 100 })
  })
})
