import { describe, expect, it } from 'vitest'
import type { Judgment } from '../../shared/finder/schemas.ts'
import { clusterOf, pickDiverse, type Ranked } from './diversity.ts'
import { applyResult, combineOrders, eloUpdate, expected, isCited, swissPairs } from './tournament.ts'

const j = (winner: 'A' | 'B' | 'tie', cited = ['E-pain-001']): Judgment => ({ pairId: 'p', winner, confidence: 0.7, reasons: [], citedEvidenceIds: cited })

describe('Elo', () => {
  it('equal ratings: a win moves 16 points each way with K=32', () => {
    const [a, b] = eloUpdate(1000, 1000, 1)
    expect(a).toBeCloseTo(1016)
    expect(b).toBeCloseTo(984)
  })
  it('a tie between equals changes nothing; between unequals it pulls them together', () => {
    expect(eloUpdate(1000, 1000, 0.5)).toEqual([1000, 1000])
    const [hi, lo] = eloUpdate(1200, 1000, 0.5)
    expect(hi).toBeLessThan(1200)
    expect(lo).toBeGreaterThan(1000)
  })
  it('is zero-sum and an upset moves more than an expected win', () => {
    const [a, b] = eloUpdate(1100, 1000, 0)
    expect(a + b).toBeCloseTo(2100)
    expect(1100 - a).toBeGreaterThan(eloUpdate(1100, 1000, 1)[0] - 1100)
    expect(expected(1000, 1000)).toBe(0.5)
  })
})

describe('order swapping', () => {
  it('agreement across orders keeps the winner (BA "A" means pair.b)', () => {
    expect(combineOrders(j('A'), j('B'))).toBe('a') // AB says A=a; BA says B=a
    expect(combineOrders(j('B'), j('A'))).toBe('b')
  })
  it('disagreement between the orders becomes a tie', () => {
    expect(combineOrders(j('A'), j('A'))).toBe('tie') // position bias: always picks the first shown
    expect(combineOrders(j('B'), j('B'))).toBe('tie')
    expect(combineOrders(j('tie'), j('B'))).toBe('tie')
  })
  it('if one order was rejected the other stands; if both, no result', () => {
    expect(combineOrders(j('A'), undefined)).toBe('a')
    expect(combineOrders(undefined, j('A'))).toBe('b')
    expect(combineOrders(undefined, undefined)).toBe('none')
  })
  it('a "none" result leaves ratings untouched', () => {
    const r = { x: 1000, y: 1000 }
    applyResult(r, { pairId: 'p', a: 'x', b: 'y' }, 'none')
    expect(r).toEqual({ x: 1000, y: 1000 })
    applyResult(r, { pairId: 'p', a: 'x', b: 'y' }, 'a')
    expect(r.x).toBeGreaterThan(r.y)
  })
})

describe('citation rule', () => {
  const allowed = new Set(['E-pain-001', 'E-pain-002'])
  it('rejects judgments with no citations or only foreign/invented ids', () => {
    expect(isCited(j('A', []), allowed)).toBe(false)
    expect(isCited(j('A', ['E-made-up-999']), allowed)).toBe(false)
  })
  it('accepts a judgment citing evidence of either candidate', () => {
    expect(isCited(j('A', ['E-pain-002', 'E-made-up-999']), allowed)).toBe(true)
  })
})

describe('Swiss pairing', () => {
  const ids = ['a', 'b', 'c', 'd', 'e']
  it('pairs everyone once per round with a bye for the odd one out', () => {
    const pairs = swissPairs(1, ids, {}, new Set())
    expect(pairs).toHaveLength(2)
    expect(new Set(pairs.flatMap((p) => [p.a, p.b])).size).toBe(4)
    expect(pairs.map((p) => p.pairId)).toEqual(['R1-P1', 'R1-P2'])
  })
  it('pairs by rating and avoids rematches when it can', () => {
    const ratings = { a: 1100, b: 1090, c: 1000, d: 990 }
    const played = new Set(['a|b'])
    const pairs = swissPairs(2, ['a', 'b', 'c', 'd'], ratings, played)
    expect(pairs[0]).toMatchObject({ a: 'a', b: 'c' })
    expect(pairs.some((p) => [p.a, p.b].sort().join('|') === 'a|b')).toBe(false)
  })
})

describe('diversity constraint', () => {
  const r = (id: string, rating: number, generator: string, cluster = id): Ranked => ({ id, rating, generator, cluster })

  it('skips a candidate from a generator already picked', () => {
    const picked = pickDiverse([r('a1', 1100, 'A'), r('a2', 1090, 'A'), r('b1', 1050, 'B'), r('c1', 1000, 'C')])
    expect(picked.map((p) => p.id)).toEqual(['a1', 'b1', 'c1'])
  })

  it('never puts two from the same cluster together when there is a choice', () => {
    const picked = pickDiverse([r('x', 1100, 'A', 'k'), r('x-s', 1095, 'B', 'k'), r('y', 1000, 'C'), r('z', 990, 'D')])
    expect(picked.map((p) => p.id)).toEqual(['x', 'y', 'z'])
  })

  it('relaxes the generator rule only when unavoidable', () => {
    const picked = pickDiverse([r('a1', 1100, 'A'), r('a2', 1090, 'A'), r('a3', 1080, 'A')])
    expect(picked.map((p) => p.id)).toEqual(['a1', 'a2', 'a3'])
  })

  it('returns what exists when there are fewer than 3', () => {
    expect(pickDiverse([r('a', 1000, 'A')])).toHaveLength(1)
  })

  it('variants share the cluster of their original', () => {
    expect(clusterOf('C-A-01-s')).toBe('C-A-01')
    expect(clusterOf('C-A-01')).toBe('C-A-01')
  })
})
