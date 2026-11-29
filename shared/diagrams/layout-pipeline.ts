// "pipeline" template (spec §4.1): a left-to-right row of 3-6 step cards with
// connectors, callouts above, chips below, dashed return loops underneath and one
// highlighted card. Hand-built and deterministic: same spec, same pixels.

import {
  CALLOUT,
  HEADER,
  LABEL,
  PAD,
  drawCallout,
  drawChips,
  edgeLabel,
  labelWidth,
  layoutHeader,
  measureCallout,
  measureChips,
  type ChipBlock,
  type LayoutCtx,
  type MeasuredCallout,
} from './parts.ts'
import type { DiagramSpec } from './schema.ts'
import {
  arrowhead,
  overlaps,
  roundedPath,
  snapUp,
  translateScene,
  type Box,
  type LayoutWarning,
  type Scene,
  type SceneEl,
} from './scene.ts'
import { fitText, fitsAt, type FittedText } from './text.ts'

export const CARD = {
  minW: 168,
  maxW: 232,
  pad: 16,
  icon: 20,
  iconGap: 16,
  r: 8,
  title: { sizes: [16, 15, 14], lh: 20, weight: 700, tracking: -0.01 },
  sub: { sizes: [13, 12], lh: 18, weight: 400 },
  subGap: 4,
}

export const CONNECTOR = { minGap: 72, clear: 16, end: 4 }
export const LOOP = { below: 28, lane: 32, r: 8, exit: 16, exitStep: 12, leg: 20, legStep: 10, edgeLeg: 20 }

type CardText = { title: FittedText; sub: FittedText | null }

function fitCard(title: string, subtitle: string | undefined, width: number, ctx: LayoutCtx): CardText {
  const inner = width - 2 * CARD.pad
  return {
    title: fitText(title, { maxWidth: inner, maxLines: 2, sizes: CARD.title.sizes, weight: CARD.title.weight, tracking: CARD.title.tracking }, ctx.measure),
    sub: subtitle ? fitText(subtitle, { maxWidth: inner, maxLines: 2, sizes: CARD.sub.sizes, weight: CARD.sub.weight }, ctx.measure) : null,
  }
}

/** Narrowest card width (on the grid) at which the title takes 1 line and the subtitle at most 2. */
function preferredWidth(title: string, subtitle: string | undefined, ctx: LayoutCtx) {
  const tFont = { size: CARD.title.sizes[0], weight: CARD.title.weight, tracking: CARD.title.tracking }
  const sFont = { size: CARD.sub.sizes[0], weight: CARD.sub.weight }
  for (let w = CARD.minW; w <= CARD.maxW; w += 4) {
    const inner = w - 2 * CARD.pad
    if (fitsAt(title, inner, 1, tFont, ctx.measure) && (!subtitle || fitsAt(subtitle, inner, 2, sFont, ctx.measure))) return w
  }
  return CARD.maxW
}

function cardHeight(t: CardText) {
  const text = t.title.lines.length * CARD.title.lh + (t.sub ? CARD.subGap + t.sub.lines.length * CARD.sub.lh : 0)
  return snapUp(CARD.pad + CARD.icon + CARD.iconGap + text + CARD.pad)
}

export function layoutPipeline(spec: DiagramSpec, ctx: LayoutCtx): Scene {
  const els: SceneEl[] = []
  const boxes: Box[] = []
  const warnings: LayoutWarning[] = []
  const nodes = spec.nodes
  const indexOf = new Map(nodes.map((n, i) => [n.id, i]))

  /* ---- cards: one width and one height for the whole row */
  const W = Math.max(...nodes.map((n) => preferredWidth(n.title, n.subtitle, ctx)))
  const texts = nodes.map((n) => fitCard(n.title, n.subtitle, W, ctx))
  const H = Math.max(...texts.map(cardHeight))
  texts.forEach((t, i) => {
    if (t.title.truncated) warnings.push({ path: `nodes.${i}.title`, message: `"${nodes[i].title}" was shortened to fit` })
    if (t.sub?.truncated) warnings.push({ path: `nodes.${i}.subtitle`, message: `Subtitle of "${nodes[i].title}" was shortened to fit` })
  })

  /* ---- gaps: wide enough for the widest connector label */
  const direct = spec.links.filter((l) => l.route !== 'loop')
  const linkAfter = (i: number) => direct.find((l) => indexOf.get(l.from) === i && indexOf.get(l.to) === i + 1)
  const widestLabel = Math.max(0, ...direct.map((l) => labelWidth(l.label, ctx)))
  const G = snapUp(Math.max(CONNECTOR.minGap, widestLabel + 2 * CONNECTOR.clear + 2 * CONNECTOR.end))

  /* ---- callouts: measure, then stagger into tiers so neighbours never collide */
  const measured = spec.callouts
    .map((c) => ({ m: measureCallout(c, ctx), i: indexOf.get(c.onNode) ?? -1 }))
    .filter((c) => c.i >= 0)
    .sort((a, b) => a.i - b.i)
  const cardX = (i: number) => i * (W + G)
  const tiers: { m: MeasuredCallout; i: number; x: number }[][] = []
  for (const c of measured) {
    const cx = cardX(c.i) + W / 2
    const x = Math.round(cx - c.m.w / 2)
    const box: Box = { role: 'callout', owner: '', x, y: 0, w: c.m.w, h: 1 }
    let tier = 0
    while (tiers[tier]?.some((o) => overlaps(box, { role: 'callout', owner: '', x: o.x, y: 0, w: o.m.w, h: 1 }, 12))) tier++
    ;(tiers[tier] ??= []).push({ ...c, x })
  }
  const tierHeights = tiers.map((t) => Math.max(...t.map((c) => c.m.h)))
  const calloutZone = tiers.length
    ? CALLOUT.gapToCard + CALLOUT.notch + tierHeights.reduce((s, h) => s + h, 0) + (tiers.length - 1) * (CALLOUT.tierGap + CALLOUT.notch)
    : 0

  /* ---- header sits above everything at y = 0; the row follows */
  const rowWidth = nodes.length * W + (nodes.length - 1) * G
  const header = layoutHeader(spec, 0, 0, Math.max(rowWidth, 480), ctx)
  els.push(...header.els)
  boxes.push(...header.boxes)
  warnings.push(...header.warnings)
  const top = snapUp(header.height + HEADER.below + calloutZone)
  const bottom = top + H
  const midY = top + H / 2

  /* ---- cards */
  nodes.forEach((n, i) => {
    const x = cardX(i)
    const hi = spec.highlight === n.id
    const t = texts[i]
    els.push({ t: 'rect', x, y: top, w: W, h: H, r: CARD.r, fill: hi ? 'accent' : 'surface', stroke: hi ? 'accent' : 'line', nodeId: n.id })
    const icon = ctx.icon(n.icon, n.kind)
    if (icon) els.push({ t: 'icon', x: x + CARD.pad, y: top + CARD.pad, size: CARD.icon, icon, color: hi ? 'accentFg' : 'fg', nodeId: n.id })
    if (spec.options.numbered)
      els.push({
        t: 'text', x: x + W - CARD.pad, y: top + CARD.pad + (CARD.icon - 16) / 2, lines: [String(i + 1).padStart(2, '0')], size: 12, lineHeight: 16,
        weight: 600, tracking: 0.04, fill: hi ? 'accentFg2' : 'fg3', anchor: 'end', nodeId: n.id,
      })
    const ty = top + CARD.pad + CARD.icon + CARD.iconGap
    els.push({
      t: 'text', x: x + CARD.pad, y: ty, lines: t.title.lines, size: t.title.size, lineHeight: CARD.title.lh, weight: CARD.title.weight,
      tracking: CARD.title.tracking, fill: hi ? 'accentFg' : 'fg', anchor: 'start', full: t.title.truncated ? n.title : undefined, nodeId: n.id,
    })
    if (t.sub)
      els.push({
        t: 'text', x: x + CARD.pad, y: ty + t.title.lines.length * CARD.title.lh + CARD.subGap, lines: t.sub.lines, size: t.sub.size,
        lineHeight: CARD.sub.lh, weight: CARD.sub.weight, fill: hi ? 'accentFg2' : 'fg2', anchor: 'start', full: t.sub.truncated ? n.subtitle : undefined, nodeId: n.id,
      })
    boxes.push({ role: 'card', owner: n.id, x, y: top, w: W, h: H })
  })

  /* ---- connectors between consecutive cards */
  for (let i = 0; i < nodes.length - 1; i++) {
    const link = linkAfter(i)
    if (!link) continue
    const x1 = cardX(i) + W + CONNECTOR.end
    const x2 = cardX(i + 1) - CONNECTOR.end
    const owner = `link:${link.from}>${link.to}`
    const head = 7
    const lineStart = link.bidirectional ? x1 + head : x1
    els.push({ t: 'path', d: `M${lineStart} ${midY} H${x2 - head}`, stroke: 'connector', dash: link.style === 'dashed' ? '4 4' : undefined })
    els.push({ t: 'path', d: arrowhead(x2, midY, 1, 0, head), stroke: 'none', fill: 'connector' })
    if (link.bidirectional) els.push({ t: 'path', d: arrowhead(x1, midY, -1, 0, head), stroke: 'none', fill: 'connector' })
    boxes.push({ role: 'connector', owner, x: x1, y: midY, w: x2 - x1, h: 1 })
    if (link.label) {
      const lab = edgeLabel(link.label, Math.round((x1 + x2) / 2), midY, owner, ctx, G - 2 * CONNECTOR.clear)
      els.push(...lab.els)
      boxes.push(lab.box)
      if (lab.truncated) warnings.push({ path: `links.${spec.links.indexOf(link)}.label`, message: `Label "${link.label}" was shortened to fit` })
    }
  }

  /* ---- callouts above their cards */
  let tierBottom = top - CALLOUT.gapToCard - CALLOUT.notch
  tiers.forEach((tier, ti) => {
    for (const c of tier) {
      const y = tierBottom - c.m.h
      const notchX = Math.round(cardX(c.i) + W / 2)
      const d = drawCallout(c.m, c.x, y, notchX, top, `callout:${nodes[c.i].id}`, `callouts.${spec.callouts.indexOf(c.m.callout)}.text`)
      els.push(...d.els)
      boxes.push(...d.boxes)
      warnings.push(...d.warnings)
    }
    tierBottom -= tierHeights[ti] + CALLOUT.tierGap + CALLOUT.notch
  })

  /* ---- chips below their cards, never wider than the card */
  let chipsBottom = bottom
  const chipBlocks = new Map<number, ChipBlock>()
  spec.chips.forEach((set, si) => {
    const i = indexOf.get(set.underNode)
    if (i === undefined) return
    const block = measureChips(set, W, ctx)
    chipBlocks.set(i, block)
    const d = drawChips(block, Math.round(cardX(i) + W / 2), bottom, `chips:${set.underNode}`, `chips.${si}`)
    els.push(...d.els)
    boxes.push(...d.boxes)
    warnings.push(...d.warnings)
    chipsBottom = Math.max(chipsBottom, bottom + block.height)
  })

  /* ---- loops: dashed return paths routed through the gaps and under everything */
  const loops = spec.links
    .filter((l) => l.route === 'loop' && indexOf.has(l.from) && indexOf.has(l.to))
    .map((l) => ({ l, s: indexOf.get(l.from)!, t: indexOf.get(l.to)! }))
    .sort((a, b) => Math.abs(a.s - a.t) - Math.abs(b.s - b.t))
  // Lanes: a loop only goes deeper (and outward) when its span overlaps a shorter loop's.
  const lanes: number[] = []
  loops.forEach((lp, k) => {
    const lo = Math.min(lp.s, lp.t)
    const hi = Math.max(lp.s, lp.t)
    const clash = loops.slice(0, k).filter((o) => Math.min(o.s, o.t) <= hi + 1 && Math.max(o.s, o.t) >= lo - 1)
    lanes.push(clash.length ? Math.max(...clash.map((o) => lanes[loops.indexOf(o)])) + 1 : 0)
  })
  const loopBase = snapUp(chipsBottom + LOOP.below)
  const loopLabels: { l: (typeof loops)[number]['l']; owner: string; from: number; to: number; y: number }[] = []
  loops.forEach(({ l, s, t }, k) => {
    const lane = lanes[k]
    const owner = `loop:${l.from}>${l.to}`
    const ly = loopBase + lane * LOOP.lane
    const exitY = bottom - LOOP.exit - lane * LOOP.exitStep
    const sx = cardX(s) + W
    const tx = cardX(t)
    // Source leg in the gap right of the source; target leg in the gap left of the target.
    const legS = sx + (s === nodes.length - 1 ? LOOP.edgeLeg : LOOP.leg) + lane * LOOP.legStep
    const legT = tx - (t === 0 ? LOOP.edgeLeg : LOOP.leg) - lane * LOOP.legStep
    const start = sx + CONNECTOR.end
    const tip = tx - CONNECTOR.end
    const head = 7
    const pts: [number, number][] = [
      [start, exitY],
      [legS, exitY],
      [legS, ly],
      [legT, ly],
      [legT, exitY],
      [tip - head, exitY],
    ]
    els.push({ t: 'path', d: roundedPath(pts, LOOP.r), stroke: 'connector', dash: '4 4' })
    els.push({ t: 'path', d: arrowhead(tip, exitY, 1, 0, head), stroke: 'none', fill: 'connector' })
    if (l.bidirectional) els.push({ t: 'path', d: arrowhead(start, exitY, -1, 0, head), stroke: 'none', fill: 'connector' })
    const segs: Box[] = [
      { role: 'loop', owner, x: start, y: exitY, w: legS - start, h: 1 },
      { role: 'loop', owner, x: legS, y: exitY, w: 1, h: ly - exitY },
      { role: 'loop', owner, x: Math.min(legS, legT), y: ly, w: Math.abs(legS - legT), h: 1 },
      { role: 'loop', owner, x: legT, y: exitY, w: 1, h: ly - exitY },
      { role: 'loop', owner, x: legT, y: exitY, w: tip - legT, h: 1 },
    ]
    boxes.push(...segs)
    if (l.label) loopLabels.push({ l, owner, from: Math.min(legS, legT), to: Math.max(legS, legT), y: ly })
  })
  // Loop labels go on after every loop is routed, at the first spot on the bottom run
  // that no other loop's leg crosses (two partly overlapping loops must cross once).
  for (const q of loopLabels) {
    const maxW = Math.max(LABEL.h, q.to - q.from - 32)
    const others = boxes.filter((b) => b.role === 'loop' && b.owner !== q.owner)
    let placed = null as ReturnType<typeof edgeLabel> | null
    for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const lab = edgeLabel(q.l.label!, Math.round(q.from + (q.to - q.from) * t), q.y, q.owner, ctx, maxW)
      const fits = lab.box.x >= q.from + 8 && lab.box.x + lab.box.w <= q.to - 8
      if (fits && !others.some((o) => overlaps(lab.box, o, 4))) {
        placed = lab
        break
      }
      placed ??= lab
    }
    els.push(...placed!.els)
    boxes.push(placed!.box)
    if (placed!.truncated) warnings.push({ path: `links.${spec.links.indexOf(q.l)}.label`, message: `Label "${q.l.label}" was shortened to fit` })
  }

  /* ---- frame: everything translated so the content box sits inside the padding */
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.w))
  const maxY = Math.max(...boxes.map((b) => b.y + b.h))
  const nodeRects = Object.fromEntries(nodes.map((n, i) => [n.id, { x: cardX(i), y: top, w: W, h: H }]))
  const scene = { els, boxes, warnings, nodes: nodeRects }
  translateScene(scene, PAD - minX, PAD - minY)
  return { ...scene, width: snapUp(maxX - minX + 2 * PAD), height: snapUp(maxY - minY + 2 * PAD) }
}
