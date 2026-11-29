// Helpers for diagram tests: a deterministic layout context and overlap checks.

import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { icons as lucideIcons } from 'lucide-react'
import { resolveIcon, type IconCatalog } from './icons.ts'
import type { LayoutCtx } from './parts.ts'
import { overlaps, type Box, type Scene } from './scene.ts'
import { estimateMeasure } from './text.ts'

const pascal = (k: string) =>
  k
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('')

const brandSlugs = new Set(
  readdirSync(join(process.cwd(), 'node_modules', 'simple-icons', 'icons'))
    .filter((f) => f.endsWith('.svg'))
    .map((f) => f.slice(0, -4)),
)

/** The real installed icon sets, as the browser sees them. */
export const realCatalog: IconCatalog = {
  hasLucide: (n) => /^[a-z0-9-]+$/.test(n) && pascal(n) in lucideIcons,
  hasBrand: (s) => brandSlugs.has(s),
}

export const testCtx: LayoutCtx = {
  measure: estimateMeasure,
  icon: (ref, kind) => resolveIcon(ref, kind, realCatalog),
}

/** Pairs of placed boxes that collide and are not allowed to. */
export function collisions(scene: Scene, opts: { ignoreConnectorCrossings?: boolean; ignoreLoopCrossings?: boolean } = {}): [Box, Box][] {
  const bad: [Box, Box][] = []
  const boxes = scene.boxes.filter((b) => b.role !== 'group')
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      if (a.owner === b.owner) continue
      const lines = new Set(['connector', 'loop'])
      // Edges may cross each other (system graphs); in pipelines they never meet anyway.
      if (opts.ignoreConnectorCrossings && lines.has(a.role) && lines.has(b.role)) continue
      // Two loops whose spans partly overlap must cross once; that is a line crossing, not a collision.
      if (opts.ignoreLoopCrossings && a.role === 'loop' && b.role === 'loop') continue
      if (overlaps(a, b)) bad.push([a, b])
    }
  }
  return bad
}

export function describeCollision([a, b]: [Box, Box]) {
  const f = (x: Box) => `${x.role}:${x.owner}@(${x.x},${x.y},${x.w}x${x.h})`
  return `${f(a)} <> ${f(b)}`
}

/** Every box lies inside the scene, inside the outer padding. */
export function outOfBounds(scene: Scene, pad = 0) {
  return scene.boxes.filter((b) => b.x < pad - 0.01 || b.y < pad - 0.01 || b.x + b.w > scene.width - pad + 0.01 || b.y + b.h > scene.height - pad + 0.01)
}
