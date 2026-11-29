// Browser side of the diagram engine: real text measurement (canvas + Satoshi),
// the icon catalog, ELK in a web worker, and one `prepareScene` that turns a spec
// into a laid-out Scene.

import ElkApi from 'elkjs/lib/elk-api.js'
import elkWorkerUrl from 'elkjs/lib/elk-worker.min.js?url'
import { icons as lucideIcons } from 'lucide-react'
import { resolveIcon, type IconCatalog, type ResolvedIcon } from '../../shared/diagrams/icons'
import { layoutDiagram } from '../../shared/diagrams/layout'
import type { ElkEngine } from '../../shared/diagrams/layout-system'
import type { LayoutCtx } from '../../shared/diagrams/parts'
import type { DiagramSpec } from '../../shared/diagrams/schema'
import type { Scene } from '../../shared/diagrams/scene'
import type { FontSpec, Measure } from '../../shared/diagrams/text'

/* ------------------------------------------------------------------ fonts + measuring */

let fontsReady: Promise<void> | null = null

/** Resolves once Satoshi is loaded at the weights diagrams use. Text is never measured before. */
export function waitForFonts() {
  fontsReady ??= (async () => {
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px Satoshi`).catch(() => [])))
    await document.fonts.ready
  })()
  return fontsReady
}

let ctx2d: CanvasRenderingContext2D | null = null
const cache = new Map<string, number>()

export const canvasMeasure: Measure = (text: string, font: FontSpec) => {
  const key = `${font.size}|${font.weight}|${font.mono ? 1 : 0}|${font.tracking ?? 0}|${text}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  ctx2d ??= document.createElement('canvas').getContext('2d')!
  ctx2d.font = `${font.weight} ${font.size}px ${font.mono ? "'Cascadia Mono', Consolas, monospace" : 'Satoshi'}`
  const tracking = (font.tracking ?? 0) * font.size
  // Older engines lack canvas letterSpacing; add the tracking by hand there.
  const native = typeof (ctx2d as { letterSpacing?: unknown }).letterSpacing === 'string'
  if (native) ctx2d.letterSpacing = `${tracking}px`
  const raw = ctx2d.measureText(text).width
  // Canvas adds spacing after the last glyph too; SVG text effectively does not.
  let w = native ? raw - (text.length ? tracking : 0) : raw + tracking * Math.max(0, text.length - 1)
  // Round up a hair so sub-pixel differences between canvas and SVG never clip.
  w = Math.ceil(w + 0.5)
  cache.set(key, w)
  return w
}

/* ------------------------------------------------------------------ icons */

const pascal = (kebab: string) =>
  kebab
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('')

type LucideComponent = (typeof lucideIcons)[keyof typeof lucideIcons]

export function lucideComponent(name: string): LucideComponent | null {
  return (lucideIcons as Record<string, LucideComponent>)[pascal(name)] ?? null
}

// One lazy loader per brand file: the keys give us every slug without loading any icon.
const brandLoaders = import.meta.glob('/node_modules/simple-icons/icons/*.svg', { query: '?raw', import: 'default' }) as Record<
  string,
  () => Promise<string>
>
const brandFile = (slug: string) => `/node_modules/simple-icons/icons/${slug}.svg`
const brandPaths = new Map<string, string>()

export const iconCatalog: IconCatalog = {
  hasLucide: (name) => /^[a-z0-9-]+$/.test(name) && lucideComponent(name) !== null,
  hasBrand: (slug) => /^[a-z0-9]+$/.test(slug) && brandFile(slug) in brandLoaders,
}

export function brandPath(slug: string) {
  return brandPaths.get(slug) ?? null
}

async function loadBrands(slugs: string[]) {
  await Promise.all(
    slugs
      .filter((s) => !brandPaths.has(s) && brandFile(s) in brandLoaders)
      .map(async (s) => {
        const svg = await brandLoaders[brandFile(s)]()
        const d = /\sd="([^"]+)"/.exec(svg)?.[1]
        if (d) brandPaths.set(s, d)
      }),
  )
}

/* ------------------------------------------------------------------ ELK in a worker */

let elk: ElkEngine | null = null

export function elkEngine(): ElkEngine {
  elk ??= new ElkApi({ workerFactory: () => new Worker(elkWorkerUrl) }) as unknown as ElkEngine
  return elk
}

/* ------------------------------------------------------------------ prepare */

/** Every icon reference a spec draws, resolved. */
function resolvedIcons(spec: DiagramSpec): ResolvedIcon[] {
  const out: (ResolvedIcon | null)[] = []
  for (const n of spec.nodes) out.push(resolveIcon(n.icon, n.kind, iconCatalog))
  for (const c of spec.callouts) out.push(resolveIcon(c.icon, null, iconCatalog))
  for (const s of spec.chips) for (const c of s.items) out.push(resolveIcon(c.icon, null, iconCatalog))
  return out.filter((x): x is ResolvedIcon => !!x)
}

export async function prepareScene(spec: DiagramSpec): Promise<Scene> {
  await waitForFonts()
  await loadBrands(resolvedIcons(spec).filter((i) => i.set === 'brand').map((i) => i.name))
  const ctx: LayoutCtx = {
    measure: canvasMeasure,
    icon: (ref, kind) => {
      const icon = resolveIcon(ref, kind, iconCatalog)
      // A brand whose file failed to load falls back rather than drawing nothing broken.
      if (icon?.set === 'brand' && !brandPaths.has(icon.name)) return kind ? resolveIcon(undefined, kind, iconCatalog) : null
      return icon
    },
  }
  return layoutDiagram(spec, ctx, elkEngine())
}
