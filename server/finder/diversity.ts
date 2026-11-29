// Finalist selection with a diversity constraint (spec §6, stage 8): no two
// finalists from the same cluster or the same generator, unless unavoidable.

export type Ranked = { id: string; rating: number; cluster: string; generator: string }

/**
 * Takes candidates best-first and picks k. Pass 1 enforces both constraints;
 * pass 2 relaxes the generator rule; pass 3 relaxes the cluster rule too.
 */
export function pickDiverse(candidates: Ranked[], k = 3): Ranked[] {
  const sorted = [...candidates].sort((a, b) => b.rating - a.rating)
  const picked: Ranked[] = []
  const passes: ((c: Ranked) => boolean)[] = [
    (c) => !picked.some((p) => p.cluster === c.cluster || p.generator === c.generator),
    (c) => !picked.some((p) => p.cluster === c.cluster),
    () => true,
  ]
  for (const ok of passes) {
    for (const c of sorted) {
      if (picked.length >= k) break
      if (!picked.includes(c) && ok(c)) picked.push(c)
    }
  }
  // Keep the final list in rating order regardless of which pass picked them.
  return picked.sort((a, b) => b.rating - a.rating)
}

/**
 * The cluster a candidate belongs to. After dedupe every survivor is its own
 * cluster; a sharpened variant ("C-A-01-s") shares the cluster of its original.
 */
export const clusterOf = (candidateId: string) => candidateId.replace(/(-s\d*)+$/, '')
