// Tournament math (spec §6, stage 7): Swiss pairing, Elo (start 1000, K=32),
// order swapping, and rejection of judgments that cite no evidence.

import type { Judgment } from '../../shared/finder/schemas.ts'

export const ELO_START = 1000
export const ELO_K = 32

export const expected = (ra: number, rb: number) => 1 / (1 + 10 ** ((rb - ra) / 400))

/** scoreA: 1 = A wins, 0.5 = tie, 0 = B wins. Returns the new ratings. */
export function eloUpdate(ra: number, rb: number, scoreA: number, k = ELO_K): [number, number] {
  const ea = expected(ra, rb)
  return [ra + k * (scoreA - ea), rb + k * (1 - scoreA - (1 - ea))]
}

export type Pair = { pairId: string; a: string; b: string }

/**
 * Swiss pairing: sort by rating (seed order breaks ties), then pair neighbours,
 * skipping rematches when possible. An odd player out gets a bye.
 */
export function swissPairs(round: number, ids: string[], ratings: Record<string, number>, played: Set<string>): Pair[] {
  const key = (x: string, y: string) => [x, y].sort().join('|')
  const pool = [...ids].sort((x, y) => (ratings[y] ?? ELO_START) - (ratings[x] ?? ELO_START) || ids.indexOf(x) - ids.indexOf(y))
  const pairs: Pair[] = []
  while (pool.length >= 2) {
    const a = pool.shift()!
    let j = pool.findIndex((b) => !played.has(key(a, b)))
    if (j < 0) j = 0 // everyone already met: allow a rematch
    const [b] = pool.splice(j, 1)
    pairs.push({ pairId: `R${round}-P${pairs.length + 1}`, a, b })
  }
  return pairs
}

/**
 * A judgment counts only if it cites at least one evidence id that belongs to
 * one of the two candidates in its pair (spec: reject judgments with no citations).
 */
export function isCited(j: Judgment, allowedIds: Set<string>) {
  return j.citedEvidenceIds.some((id) => allowedIds.has(id))
}

export type PairResult = 'a' | 'b' | 'tie' | 'none'

/**
 * Combines the two orders for one persona. In the BA order the candidates were
 * shown swapped, so its "A" means pair.b. Disagreement between the orders is a
 * tie. If one order was rejected, the other stands alone; if both, no result.
 */
export function combineOrders(ab: Judgment | undefined, ba: Judgment | undefined): PairResult {
  const fromAB = ab ? (ab.winner === 'A' ? 'a' : ab.winner === 'B' ? 'b' : 'tie') : null
  const fromBA = ba ? (ba.winner === 'A' ? 'b' : ba.winner === 'B' ? 'a' : 'tie') : null
  if (fromAB && fromBA) return fromAB === fromBA ? fromAB : 'tie'
  return fromAB ?? fromBA ?? 'none'
}

/** Applies one result to the ratings in place. `none` changes nothing. */
export function applyResult(ratings: Record<string, number>, pair: Pair, result: PairResult) {
  if (result === 'none') return
  const score = result === 'a' ? 1 : result === 'b' ? 0 : 0.5
  const [ra, rb] = eloUpdate(ratings[pair.a] ?? ELO_START, ratings[pair.b] ?? ELO_START, score)
  ratings[pair.a] = ra
  ratings[pair.b] = rb
}
