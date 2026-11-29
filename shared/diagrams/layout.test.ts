import * as elkModule from 'elkjs/lib/elk.bundled.js'
import { describe, expect, it } from 'vitest'
import { FIXTURES, systemEvents, systemLocalTool, systemWebApp } from './fixtures.ts'
import { describeSpec, layoutDiagram } from './layout.ts'
import { CARD, layoutPipeline } from './layout-pipeline.ts'
import { layoutSystem, type ElkEngine } from './layout-system.ts'
import { CURATED_LUCIDE } from './icons.ts'
import { DiagramSpec, type DiagramSpecInput } from './schema.ts'
import type { TextEl } from './scene.ts'
import { estimateMeasure } from './text.ts'
import { collisions, describeCollision, outOfBounds, testCtx } from './test-utils.ts'
import { validateSpec, formatIssues } from './validate.ts'

// elkjs is CommonJS: the constructor is the module itself or its default, depending on the loader.
const ElkCtor = ((elkModule as unknown as { default?: unknown }).default ?? elkModule) as new () => ElkEngine
const elk = new ElkCtor()

/* ------------------------------------------------------------------ random pipelines */

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const WORDS = 'deploy request worker storage cache review webhook gateway schema payload partition replica metrics notify session token build image release preview stream ingest index search render archive'.split(' ')

function phrase(rand: () => number, max: number) {
  let out = ''
  for (;;) {
    const w = WORDS[Math.floor(rand() * WORDS.length)]
    const next = out ? `${out} ${w}` : w
    if (next.length > max) return out || w.slice(0, max)
    out = next
    if (rand() < 0.08) return out
  }
}

/** A pipeline at the limits: long text everywhere, 3 callouts, chips on every node, loops. */
function randomPipeline(seed: number): DiagramSpecInput {
  const rand = rng(seed)
  const n = 3 + Math.floor(rand() * 4)
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    kind: 'step' as const,
    icon: `lucide:${CURATED_LUCIDE[Math.floor(rand() * CURATED_LUCIDE.length)]}`,
    title: phrase(rand, 24),
    subtitle: rand() < 0.9 ? phrase(rand, 48) : undefined,
  }))
  const links: DiagramSpecInput['links'] = nodes.slice(1).map((node, i) => ({ from: nodes[i].id, to: node.id, label: rand() < 0.8 ? phrase(rand, 18) : undefined }))
  const loops = Math.floor(rand() * 3)
  const seen = new Set<string>()
  for (let k = 0; k < loops; k++) {
    const s = Math.floor(rand() * n)
    let t = Math.floor(rand() * n)
    if (t === s) t = (s + 1) % n
    if (seen.has(`${s}>${t}`)) continue
    seen.add(`${s}>${t}`)
    links.push({ from: nodes[s].id, to: nodes[t].id, label: phrase(rand, 18), route: 'loop' })
  }
  const calloutNodes = [...nodes].sort(() => rand() - 0.5).slice(0, 3)
  return {
    version: 1,
    template: 'pipeline',
    title: phrase(rand, 60),
    subtitle: phrase(rand, 100),
    nodes,
    links,
    callouts: calloutNodes.map((c) => ({ onNode: c.id, icon: 'lucide:zap', text: phrase(rand, 40) })),
    chips: nodes.map((node) => ({
      underNode: node.id,
      items: Array.from({ length: 1 + Math.floor(rand() * 4) }, () => ({ label: phrase(rand, 16), icon: rand() < 0.5 ? 'brand:docker' : undefined })),
    })),
    highlight: nodes[n - 1].id,
  }
}

describe('pipeline layout', () => {
  it('never overlaps or overflows: 200 random pipelines at the limits', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const input = randomPipeline(seed)
      const v = validateSpec(input)
      expect(v.ok, `seed ${seed}: ${formatIssues(v.issues)}`).toBe(true)
      const scene = layoutPipeline(v.spec!, testCtx)

      const bad = collisions(scene, { ignoreLoopCrossings: true })
      expect(bad.map(describeCollision), `seed ${seed}`).toEqual([])
      expect(outOfBounds(scene, 47), `seed ${seed}`).toEqual([])

      // Card text stays inside the card's inner width.
      const inner = Object.values(scene.nodes)[0].w - 2 * CARD.pad
      for (const el of scene.els.filter((e): e is TextEl => e.t === 'text' && !!e.nodeId && !e.mono && e.anchor === 'start')) {
        for (const line of el.lines) expect(estimateMeasure(line, { size: el.size, weight: el.weight, tracking: el.tracking }), `seed ${seed}: "${line}"`).toBeLessThanOrEqual(inner + 0.01)
      }
    }
  })

  it('cards share one size, sit on one row, and snap to the 4px grid', () => {
    const scene = layoutPipeline(DiagramSpec.parse(FIXTURES['pipeline-reference']), testCtx)
    const cards = Object.values(scene.nodes)
    expect(new Set(cards.map((c) => `${c.w}x${c.h}`)).size).toBe(1)
    expect(new Set(cards.map((c) => c.y)).size).toBe(1)
    for (const c of cards) for (const v of [c.x, c.y, c.w, c.h]) expect(v % 4).toBe(0)
    expect(scene.width % 4).toBe(0)
    expect(scene.height % 4).toBe(0)
  })

  it('is deterministic', () => {
    const spec = DiagramSpec.parse(FIXTURES['pipeline-dense'])
    expect(JSON.stringify(layoutPipeline(spec, testCtx))).toBe(JSON.stringify(layoutPipeline(spec, testCtx)))
  })

  it('reports truncated text as warnings', () => {
    const spec = DiagramSpec.parse(FIXTURES['pipeline-reference'])
    const tiny = { ...testCtx, measure: (t: string, f: Parameters<typeof estimateMeasure>[1]) => estimateMeasure(t, f) * 3 }
    const scene = layoutPipeline(spec, tiny)
    expect(scene.warnings.some((w) => /shortened to fit/.test(w.message))).toBe(true)
  })
})

/* ------------------------------------------------------------------ system (ELK) */

describe('system layout (ELK smoke)', () => {
  for (const [name, input] of Object.entries({ systemWebApp, systemLocalTool, systemEvents })) {
    it(`${name}: cards, groups, labels, callouts and chips never collide`, async () => {
      const spec = DiagramSpec.parse(input)
      const scene = await layoutSystem(spec, testCtx, elk)
      expect(Object.keys(scene.nodes).sort()).toEqual(spec.nodes.map((n) => n.id).sort())
      expect(collisions(scene, { ignoreConnectorCrossings: true }).map(describeCollision)).toEqual([])
      expect(outOfBounds(scene, 47)).toEqual([])

      // Every grouped card lies inside its group's container.
      for (const g of spec.groups) {
        const box = scene.boxes.find((b) => b.role === 'group' && b.owner === `group:${g.id}`)
        for (const n of spec.nodes.filter((x) => x.group === g.id)) {
          const c = scene.nodes[n.id]
          expect(box, g.id).toBeDefined()
          expect(c.x >= box!.x && c.y >= box!.y && c.x + c.w <= box!.x + box!.w && c.y + c.h <= box!.y + box!.h, `${n.id} in ${g.id}`).toBe(true)
        }
      }
      // Each labelled link gets exactly one label.
      const labelled = spec.links.filter((l) => l.label).length
      expect(scene.boxes.filter((b) => b.role === 'label' && b.owner.startsWith('link:')).length).toBe(labelled)
    })
  }

  it('dispatches by template', async () => {
    const p = await layoutDiagram(DiagramSpec.parse(FIXTURES['pipeline-reference']), testCtx, elk)
    const s = await layoutDiagram(DiagramSpec.parse(systemWebApp), testCtx, elk)
    expect(p.boxes.some((b) => b.role === 'group')).toBe(false)
    expect(s.boxes.some((b) => b.role === 'group')).toBe(true)
  })
})

describe('describeSpec (accessible description)', () => {
  it('names the steps, loops and highlight', () => {
    const d = describeSpec(DiagramSpec.parse(FIXTURES['pipeline-reference']))
    expect(d).toContain('A 5-step pipeline: Push a branch, then Build the image')
    expect(d).toContain('Live preview to Push a branch (redeploy on push), looping back')
    expect(d).toContain('Highlighted: Live preview.')
  })
  it('names groups and connections for systems', () => {
    const d = describeSpec(DiagramSpec.parse(systemWebApp))
    expect(d).toContain('Backend: API server, Auth, Worker, Job queue.')
    expect(d).toContain('API server to Bookings DB (read/write)')
  })
})
