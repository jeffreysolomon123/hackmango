// Building blocks shared by both templates: the diagram header, callout bubbles,
// chip sets, edge labels and card text. All sizes sit on the 4px grid.

import type { ResolvedIcon } from './icons.ts'
import type { Callout, ChipSet, DiagramSpec, NodeKind } from './schema.ts'
import { snapUp, type Box, type LayoutWarning, type SceneEl } from './scene.ts'
import { fitText, truncate, type FittedText, type Measure } from './text.ts'

export type LayoutCtx = {
  measure: Measure
  /** Resolve an icon reference; null means "draw no icon". */
  icon: (ref: string | undefined, kind: NodeKind | null) => ResolvedIcon | null
}

export const PAD = 48

export const HEADER = {
  title: { sizes: [28, 26, 24], lh: 32, weight: 700, tracking: -0.02 },
  subtitle: { sizes: [15, 14], lh: 22, weight: 400 },
  gap: 8,
  /** Space between the header and the diagram body. */
  below: 40,
}

export const LABEL = { size: 12, lh: 16, weight: 500, padX: 6, h: 20 }

export const CALLOUT = {
  maxW: 216,
  padX: 10,
  padY: 8,
  icon: 14,
  iconGap: 6,
  size: 12,
  lh: 16,
  weight: 500,
  r: 8,
  notch: 6,
  /** Notch tip to the card top. */
  gapToCard: 12,
  tierGap: 12,
}

export const CHIP = { h: 24, padX: 8, icon: 12, iconGap: 6, size: 12, weight: 500, gap: 8, rowGap: 8, stem: 12, drop: 8, r: 4 }

/* ------------------------------------------------------------------ header */

export type Header = { els: SceneEl[]; boxes: Box[]; height: number; warnings: LayoutWarning[] }

/** Title + subtitle, top-left at (x, y), wrapped to `maxWidth`. */
export function layoutHeader(spec: DiagramSpec, x: number, y: number, maxWidth: number, ctx: LayoutCtx): Header {
  const els: SceneEl[] = []
  const warnings: LayoutWarning[] = []
  const t = fitText(spec.title, { maxWidth, maxLines: 2, sizes: HEADER.title.sizes, weight: HEADER.title.weight, tracking: HEADER.title.tracking }, ctx.measure)
  if (t.truncated) warnings.push({ path: 'title', message: 'Diagram title was shortened to fit' })
  els.push({
    t: 'text', x, y, lines: t.lines, size: t.size, lineHeight: HEADER.title.lh, weight: HEADER.title.weight,
    tracking: HEADER.title.tracking, fill: 'fg', anchor: 'start', full: t.truncated ? spec.title : undefined,
  })
  let h = t.lines.length * HEADER.title.lh
  let w = t.width
  if (spec.subtitle) {
    const s = fitText(spec.subtitle, { maxWidth: Math.min(maxWidth, 720), maxLines: 2, sizes: HEADER.subtitle.sizes, weight: HEADER.subtitle.weight }, ctx.measure)
    if (s.truncated) warnings.push({ path: 'subtitle', message: 'Diagram subtitle was shortened to fit' })
    els.push({
      t: 'text', x, y: y + h + HEADER.gap, lines: s.lines, size: s.size, lineHeight: HEADER.subtitle.lh, weight: HEADER.subtitle.weight,
      fill: 'fg2', anchor: 'start', full: s.truncated ? spec.subtitle : undefined,
    })
    h += HEADER.gap + s.lines.length * HEADER.subtitle.lh
    w = Math.max(w, s.width)
  }
  return { els, boxes: [{ role: 'title', owner: 'header', x, y, w, h }], height: h, warnings }
}

/* ------------------------------------------------------------------ edge labels */

/** A label centred at (cx, cy) on a line, with a background pad so the line never runs through text. */
export function edgeLabel(text: string, cx: number, cy: number, owner: string, ctx: LayoutCtx, maxWidth = 160) {
  const font = { size: LABEL.size, weight: LABEL.weight }
  const shown = truncate(text, maxWidth - 2 * LABEL.padX, font, ctx.measure)
  const w = snapUp(ctx.measure(shown, font) + 2 * LABEL.padX)
  const x = cx - w / 2
  const y = cy - LABEL.h / 2
  const els: SceneEl[] = [
    { t: 'rect', x, y, w, h: LABEL.h, r: 4, fill: 'bg' },
    { t: 'text', x: cx, y: y + (LABEL.h - LABEL.lh) / 2, lines: [shown], size: LABEL.size, lineHeight: LABEL.lh, weight: LABEL.weight, fill: 'fg2', anchor: 'middle', full: shown !== text ? text : undefined },
  ]
  return { els, box: { role: 'label', owner, x, y, w, h: LABEL.h } as Box, truncated: shown !== text }
}

/** Width a label needs, including its pad. */
export function labelWidth(text: string | undefined, ctx: LayoutCtx) {
  if (!text) return 0
  return snapUp(ctx.measure(text, { size: LABEL.size, weight: LABEL.weight }) + 2 * LABEL.padX)
}

/* ------------------------------------------------------------------ callouts */

export type MeasuredCallout = { callout: Callout; text: FittedText; icon: ResolvedIcon | null; w: number; h: number }

export function measureCallout(callout: Callout, ctx: LayoutCtx): MeasuredCallout {
  const icon = callout.icon ? ctx.icon(callout.icon, null) : null
  const iconW = icon ? CALLOUT.icon + CALLOUT.iconGap : 0
  const text = fitText(callout.text, { maxWidth: CALLOUT.maxW - 2 * CALLOUT.padX - iconW, maxLines: 2, sizes: [CALLOUT.size], weight: CALLOUT.weight }, ctx.measure)
  return {
    callout,
    text,
    icon,
    w: snapUp(2 * CALLOUT.padX + iconW + text.width),
    h: 2 * CALLOUT.padY + text.lines.length * CALLOUT.lh,
  }
}

/**
 * Draw a bubble whose box is (x, y, w, h). side "bottom": the notch sits on the bottom
 * edge at x = `notchAt` and a stem runs down to y = `target`. side "right": the notch
 * sits on the right edge at y = `notchAt` and the stem runs right to x = `target`.
 */
export function drawCallout(
  m: MeasuredCallout,
  x: number,
  y: number,
  notchAt: number,
  target: number,
  owner: string,
  path: string,
  side: 'bottom' | 'right' = 'bottom',
) {
  const { r, notch: n, padX, padY, icon: iconSize, iconGap, lh } = CALLOUT
  const x1 = x + m.w
  const y1 = y + m.h
  const right =
    side === 'right'
      ? `V${notchAt - n} L${x1 + n} ${notchAt} L${x1} ${notchAt + n} V${y1 - r}`
      : `V${y1 - r}`
  const bottom = side === 'bottom' ? `H${notchAt + n} L${notchAt} ${y1 + n} L${notchAt - n} ${y1} H${x + r}` : `H${x + r}`
  const d =
    `M${x + r} ${y} H${x1 - r} Q${x1} ${y} ${x1} ${y + r} ${right} Q${x1} ${y1} ${x1 - r} ${y1} ` +
    `${bottom} Q${x} ${y1} ${x} ${y1 - r} V${y + r} Q${x} ${y} ${x + r} ${y} Z`
  const els: SceneEl[] = [{ t: 'path', d, stroke: 'lineStrong', fill: 'surface', nodeId: owner }]
  const boxes: Box[] = []
  if (side === 'bottom') {
    const tip = y1 + n
    if (target > tip) {
      els.push({ t: 'path', d: `M${notchAt} ${tip} V${target}`, stroke: 'lineStrong' })
      boxes.push({ role: 'stem', owner, x: notchAt, y: tip, w: 1, h: target - tip })
    }
    boxes.push({ role: 'callout', owner, x, y, w: m.w, h: m.h + n })
  } else {
    const tip = x1 + n
    if (target > tip) {
      els.push({ t: 'path', d: `M${tip} ${notchAt} H${target}`, stroke: 'lineStrong' })
      boxes.push({ role: 'stem', owner, x: tip, y: notchAt, w: target - tip, h: 1 })
    }
    boxes.push({ role: 'callout', owner, x, y, w: m.w + n, h: m.h })
  }
  let tx = x + padX
  if (m.icon) {
    els.push({ t: 'icon', x: tx, y: y + padY + (lh - iconSize) / 2, size: iconSize, icon: m.icon, color: 'fg2' })
    tx += iconSize + iconGap
  }
  els.push({
    t: 'text', x: tx, y: y + padY, lines: m.text.lines, size: m.text.size, lineHeight: lh, weight: CALLOUT.weight, fill: 'fg', anchor: 'start',
    full: m.text.truncated ? m.callout.text : undefined,
  })
  const warnings: LayoutWarning[] = m.text.truncated ? [{ path, message: 'Callout text was shortened to fit' }] : []
  return { els, boxes, warnings }
}

/* ------------------------------------------------------------------ chips */

type MeasuredChip = { label: string; full: string; icon: ResolvedIcon | null; w: number }

export type ChipBlock = {
  rows: MeasuredChip[][]
  /** Height below the anchor (card bottom), including stem, bracket and rows. */
  height: number
  width: number
  truncated: boolean
}

export function measureChips(set: ChipSet, maxRowWidth: number, ctx: LayoutCtx): ChipBlock {
  const font = { size: CHIP.size, weight: CHIP.weight }
  let truncated = false
  const chips: MeasuredChip[] = set.items.map((c) => {
    const icon = c.icon ? ctx.icon(c.icon, null) : null
    const iconW = icon ? CHIP.icon + CHIP.iconGap : 0
    const label = truncate(c.label, maxRowWidth - 2 * CHIP.padX - iconW, font, ctx.measure)
    if (label !== c.label) truncated = true
    return { label, full: c.label, icon, w: snapUp(2 * CHIP.padX + iconW + ctx.measure(label, font)) }
  })
  const rows: MeasuredChip[][] = []
  let row: MeasuredChip[] = []
  let rowW = 0
  for (const c of chips) {
    const next = row.length ? rowW + CHIP.gap + c.w : c.w
    if (row.length && next > maxRowWidth) {
      rows.push(row)
      row = [c]
      rowW = c.w
    } else {
      row.push(c)
      rowW = next
    }
  }
  if (row.length) rows.push(row)
  const rowWidth = (r: MeasuredChip[]) => r.reduce((s, c) => s + c.w, 0) + CHIP.gap * (r.length - 1)
  const height = CHIP.stem + CHIP.drop + rows.length * CHIP.h + (rows.length - 1) * CHIP.rowGap
  return { rows, height, width: Math.max(...rows.map(rowWidth)), truncated }
}

/** Chips stacked one per row, for a block that hangs off a card's right side. */
export function measureChipColumn(set: ChipSet, maxWidth: number, ctx: LayoutCtx): ChipBlock {
  const wide = measureChips(set, maxWidth, ctx)
  const chips = wide.rows.flat()
  const rows = chips.map((c) => [c])
  return {
    rows,
    height: rows.length * CHIP.h + (rows.length - 1) * CHIP.rowGap,
    width: CHIP.stem + CHIP.drop + Math.max(...chips.map((c) => c.w)),
    truncated: wide.truncated,
  }
}

/** Draw a one-chip-per-row block to the right of (left, cy): stem, vertical bracket, drops, chips. */
export function drawChipColumn(block: ChipBlock, left: number, cy: number, owner: string, path: string) {
  const els: SceneEl[] = []
  const boxes: Box[] = []
  const bracketX = left + CHIP.stem
  const chipX = bracketX + CHIP.drop
  let y = Math.round(cy - block.height / 2)
  const centres: number[] = []
  for (const [c] of block.rows) {
    els.push({ t: 'rect', x: chipX, y, w: c.w, h: CHIP.h, r: CHIP.r, fill: 'surface', stroke: 'line', nodeId: owner })
    let tx = chipX + CHIP.padX
    if (c.icon) {
      els.push({ t: 'icon', x: tx, y: y + (CHIP.h - CHIP.icon) / 2, size: CHIP.icon, icon: c.icon, color: 'fg2' })
      tx += CHIP.icon + CHIP.iconGap
    }
    els.push({
      t: 'text', x: tx, y: y + (CHIP.h - 16) / 2, lines: [c.label], size: CHIP.size, lineHeight: 16, weight: CHIP.weight, fill: 'fg2', anchor: 'start',
      full: c.label !== c.full ? c.full : undefined,
    })
    boxes.push({ role: 'chip', owner, x: chipX, y, w: c.w, h: CHIP.h })
    centres.push(y + CHIP.h / 2)
    y += CHIP.h + CHIP.rowGap
  }
  const lo = Math.min(cy, ...centres)
  const hi = Math.max(cy, ...centres)
  let d = `M${left} ${cy} H${bracketX}`
  if (hi > lo) d += ` M${bracketX} ${lo} V${hi}`
  for (const c of centres) d += ` M${bracketX} ${c} H${chipX}`
  els.unshift({ t: 'path', d, stroke: 'lineStrong' })
  boxes.push({ role: 'bracket', owner, x: left, y: lo, w: chipX - left, h: Math.max(1, hi - lo) })
  const warnings: LayoutWarning[] = block.truncated ? [{ path, message: 'A chip label was shortened to fit' }] : []
  return { els, boxes, warnings }
}

/** Draw a chip block hanging from (cx, top): stem, bracket over the first row, drops, chips. */
export function drawChips(block: ChipBlock, cx: number, top: number, owner: string, path: string) {
  const els: SceneEl[] = []
  const boxes: Box[] = []
  const rowWidth = (r: MeasuredChip[]) => r.reduce((s, c) => s + c.w, 0) + CHIP.gap * (r.length - 1)
  const bracketY = top + CHIP.stem
  let y = bracketY + CHIP.drop

  block.rows.forEach((row, ri) => {
    let x = snapUp(cx - rowWidth(row) / 2)
    const centres: number[] = []
    for (const c of row) {
      els.push({ t: 'rect', x, y, w: c.w, h: CHIP.h, r: CHIP.r, fill: 'surface', stroke: 'line', nodeId: owner })
      let tx = x + CHIP.padX
      if (c.icon) {
        els.push({ t: 'icon', x: tx, y: y + (CHIP.h - CHIP.icon) / 2, size: CHIP.icon, icon: c.icon, color: 'fg2' })
        tx += CHIP.icon + CHIP.iconGap
      }
      els.push({
        t: 'text', x: tx, y: y + (CHIP.h - 16) / 2, lines: [c.label], size: CHIP.size, lineHeight: 16, weight: CHIP.weight, fill: 'fg2', anchor: 'start',
        full: c.label !== c.full ? c.full : undefined,
      })
      boxes.push({ role: 'chip', owner, x, y, w: c.w, h: CHIP.h })
      centres.push(Math.round(x + c.w / 2))
      x += c.w + CHIP.gap
    }
    if (ri === 0) {
      const lo = Math.min(cx, ...centres)
      const hi = Math.max(cx, ...centres)
      let d = `M${cx} ${top} V${bracketY}`
      if (hi > lo) d += ` M${lo} ${bracketY} H${hi}`
      for (const c of centres) d += ` M${c} ${bracketY} V${y}`
      els.unshift({ t: 'path', d, stroke: 'lineStrong' })
      boxes.push({ role: 'bracket', owner, x: lo, y: top, w: Math.max(1, hi - lo), h: y - top })
    }
    y += CHIP.h + CHIP.rowGap
  })
  const warnings: LayoutWarning[] = block.truncated ? [{ path, message: 'A chip label was shortened to fit' }] : []
  return { els, boxes, warnings }
}
