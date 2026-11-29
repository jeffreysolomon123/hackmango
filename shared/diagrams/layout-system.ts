// "system" template (spec §4.2): any graph that is not a clean linear flow. Node
// sizes come from measured text; ELK (layered, orthogonal routing) places nodes,
// groups, edges and edge labels. ELK is injected so the browser can run it in a
// web worker while node tests run it in-process.

import {
  CALLOUT,
  HEADER,
  LABEL,
  PAD,
  drawCallout,
  drawChipColumn,
  drawChips,
  edgeLabel,
  layoutHeader,
  measureCallout,
  measureChipColumn,
  measureChips,
  type ChipBlock,
  type LayoutCtx,
  type MeasuredCallout,
} from './parts.ts'
import type { DiagramNode, DiagramSpec, NodeKind } from './schema.ts'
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
import { fitText, fitsAt, truncate, type FittedText } from './text.ts'

/* ------------------------------------------------------------------ ELK types (the subset used) */

export type ElkPort = { id: string; x?: number; y?: number; width?: number; height?: number; layoutOptions?: Record<string, string> }
export type ElkLabel = { text: string; width: number; height: number; x?: number; y?: number }
export type ElkSection = { startPoint: { x: number; y: number }; endPoint: { x: number; y: number }; bendPoints?: { x: number; y: number }[] }
export type ElkEdge = { id: string; sources: string[]; targets: string[]; labels?: ElkLabel[]; sections?: ElkSection[] }
export type ElkNode = {
  id: string
  x?: number
  y?: number
  width?: number
  height?: number
  children?: ElkNode[]
  ports?: ElkPort[]
  edges?: ElkEdge[]
  layoutOptions?: Record<string, string>
}
export type ElkEngine = { layout: (graph: ElkNode) => Promise<ElkNode> }

/* ------------------------------------------------------------------ sizes */

export const SYS = {
  minW: 152,
  maxW: 232,
  padX: 12,
  padY: 12,
  icon: 16,
  iconGap: 10,
  r: 8,
  title: { sizes: [14, 13], lh: 18, weight: 700, tracking: -0.01 },
  sub: { sizes: [12], lh: 16, weight: 400 },
  subGap: 2,
  group: { top: 44, side: 20, bottom: 20, r: 12, labelSize: 12 },
  /** Space between a card and its side annex (callout or chips) in TB layouts. */
  annexGap: 12,
  queueOffset: 4,
}

/** Spacing applies per parent in ELK, so groups need the same values as the root. */
const ELK_SPACING = (layerGap: number): Record<string, string> => ({
  'elk.spacing.nodeNode': '40',
  'elk.layered.spacing.nodeNodeBetweenLayers': String(layerGap),
  'elk.spacing.edgeNode': '24',
  'elk.spacing.edgeEdge': '16',
  'elk.layered.spacing.edgeNodeBetweenLayers': '24',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '16',
})

const ELK_OPTIONS = (direction: 'LR' | 'TB', layerGap: number): Record<string, string> => ({
  ...ELK_SPACING(layerGap),
  'elk.algorithm': 'layered',
  'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.json.edgeCoords': 'ROOT',
  'elk.json.shapeCoords': 'ROOT',
  'elk.padding': '[top=0,left=0,bottom=0,right=0]',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
  'elk.layered.mergeEdges': 'false',
})

type CardText = { title: FittedText; sub: FittedText | null }

function textWidth(w: number) {
  return w - 2 * SYS.padX - SYS.icon - SYS.iconGap
}

function fitCard(n: DiagramNode, w: number, ctx: LayoutCtx): CardText {
  const inner = textWidth(w)
  return {
    title: fitText(n.title, { maxWidth: inner, maxLines: 2, sizes: SYS.title.sizes, weight: SYS.title.weight, tracking: SYS.title.tracking }, ctx.measure),
    sub: n.subtitle ? fitText(n.subtitle, { maxWidth: inner, maxLines: 2, sizes: SYS.sub.sizes, weight: SYS.sub.weight }, ctx.measure) : null,
  }
}

function preferredWidth(n: DiagramNode, ctx: LayoutCtx) {
  const tFont = { size: SYS.title.sizes[0], weight: SYS.title.weight, tracking: SYS.title.tracking }
  const sFont = { size: SYS.sub.sizes[0], weight: SYS.sub.weight }
  for (let w = SYS.minW; w <= SYS.maxW; w += 4) {
    if (fitsAt(n.title, textWidth(w), 1, tFont, ctx.measure) && (!n.subtitle || fitsAt(n.subtitle, textWidth(w), 2, sFont, ctx.measure))) return w
  }
  return SYS.maxW
}

function cardHeight(t: CardText) {
  const text = t.title.lines.length * SYS.title.lh + (t.sub ? SYS.subGap + t.sub.lines.length * SYS.sub.lh : 0)
  return snapUp(SYS.padY + Math.max(SYS.icon, text) + SYS.padY)
}

/** Card frame per kind. Differences stay minimal and never rely on colour alone. */
function drawFrame(kind: NodeKind, x: number, y: number, w: number, h: number, hi: boolean, id: string): SceneEl[] {
  const fill = hi ? 'accent' : 'surface'
  const stroke = hi ? 'accent' : 'lineStrong'
  switch (kind) {
    case 'external':
      return [{ t: 'rect', x, y, w, h, r: SYS.r, fill, stroke: hi ? 'accent' : 'fg3', dash: '4 3', nodeId: id }]
    case 'user':
      return [{ t: 'rect', x, y, w, h, r: Math.min(20, h / 2), fill, stroke, nodeId: id }]
    case 'queue': {
      const o = SYS.queueOffset
      return [
        { t: 'rect', x: x + o, y: y + o, w, h, r: SYS.r, fill: 'surface', stroke: 'line', nodeId: id },
        { t: 'rect', x, y, w, h, r: SYS.r, fill, stroke, nodeId: id },
      ]
    }
    case 'datastore':
      // A cylinder hint: a second rule just under the top edge.
      return [
        { t: 'rect', x, y, w, h, r: SYS.r, fill, stroke, nodeId: id },
        { t: 'path', d: `M${x + 4} ${y + 6} H${x + w - 4}`, stroke: hi ? 'accentFg2' : 'line', nodeId: id },
      ]
    default:
      return [{ t: 'rect', x, y, w, h, r: SYS.r, fill, stroke, nodeId: id }]
  }
}

type Annex = {
  callout: MeasuredCallout | null
  chips: ChipBlock | null
  /** Card position inside the ELK box. */
  cx: number
  cy: number
  w: number
  h: number
}

export async function layoutSystem(spec: DiagramSpec, ctx: LayoutCtx, elk: ElkEngine): Promise<Scene> {
  const els: SceneEl[] = []
  const boxes: Box[] = []
  const warnings: LayoutWarning[] = []
  const dir = spec.options.direction
  const nodes = spec.nodes

  /* ---- card size: one width and height for every card */
  const W = Math.max(...nodes.map((n) => preferredWidth(n, ctx)))
  const texts = new Map(nodes.map((n) => [n.id, fitCard(n, W, ctx)]))
  const H = Math.max(...[...texts.values()].map(cardHeight))
  nodes.forEach((n, i) => {
    const t = texts.get(n.id)!
    if (t.title.truncated) warnings.push({ path: `nodes.${i}.title`, message: `"${n.title}" was shortened to fit` })
    if (t.sub?.truncated) warnings.push({ path: `nodes.${i}.subtitle`, message: `Subtitle of "${n.title}" was shortened to fit` })
  })

  /* ---- annexes: callouts and chips make the ELK box bigger, so ELK keeps them clear */
  const annex = new Map<string, Annex>()
  for (const n of nodes) {
    const extra = n.kind === 'queue' ? SYS.queueOffset : 0
    const c = spec.callouts.find((x) => x.onNode === n.id)
    const set = spec.chips.find((x) => x.underNode === n.id)
    const callout = c ? measureCallout(c, ctx) : null
    if (dir === 'LR') {
      const chips = set ? measureChips(set, W, ctx) : null
      const above = callout ? callout.h + CALLOUT.notch + CALLOUT.gapToCard : 0
      const w = Math.max(W, callout?.w ?? 0)
      annex.set(n.id, { callout, chips, cx: Math.round((w - W) / 2), cy: above, w: w + extra, h: above + H + extra + (chips?.height ?? 0) })
    } else {
      const chips = set ? measureChipColumn(set, W, ctx) : null
      const left = callout ? callout.w + CALLOUT.notch + SYS.annexGap : 0
      const h = Math.max(H + extra, callout?.h ?? 0, chips?.height ?? 0)
      annex.set(n.id, { callout, chips, cx: left, cy: Math.round((h - H) / 2), w: left + W + extra + (chips?.width ?? 0), h })
    }
  }

  /* ---- the ELK graph: groups are compound nodes; every edge end gets its own port on the card */
  const PORT_STEP = 12
  /** Port offsets along a side of length `len`, centred, PORT_STEP apart. */
  const spread = (k: number, len: number) => {
    const step = Math.min(PORT_STEP, (len - 16) / Math.max(1, k - 1))
    return Array.from({ length: k }, (_, i) => Math.round(len / 2 + (i - (k - 1) / 2) * step))
  }
  type PortOrder = Map<string, { out: number[]; in: number[] }>

  const elkNode = (n: DiagramNode, order: PortOrder | null): ElkNode => {
    const a = annex.get(n.id)!
    const outs = order?.get(n.id)?.out ?? [-1]
    const ins = order?.get(n.id)?.in ?? [-1]
    const side = (len: number, list: number[]) => (order ? spread(list.length, len) : list.map(() => len / 2))
    const outPos = side(dir === 'LR' ? H : W, outs)
    const inPos = side(dir === 'LR' ? H : W, ins)
    const name = (kind: 'in' | 'out', e: number) => (order ? `${n.id}.${kind}.${e}` : `${n.id}.${kind}`)
    const ports: ElkPort[] = [
      ...ins.map((e, k) =>
        dir === 'LR'
          ? { id: name('in', e), x: a.cx, y: a.cy + inPos[k], width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } }
          : { id: name('in', e), x: a.cx + inPos[k], y: a.cy, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'NORTH' } },
      ),
      ...outs.map((e, k) =>
        dir === 'LR'
          ? { id: name('out', e), x: a.cx + W, y: a.cy + outPos[k], width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } }
          : { id: name('out', e), x: a.cx + outPos[k], y: a.cy + H, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'SOUTH' } },
      ),
    ]
    return { id: n.id, width: a.w, height: a.h, ports, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } }
  }
  const groupIds = new Set(spec.groups.map((g) => g.id))
  const labelFont = { size: LABEL.size, weight: LABEL.weight }
  const labels = spec.links.map((l) => (l.label ? truncate(l.label, 140, labelFont, ctx.measure) : ''))
  // Labels sit on the lines (placed after routing), so the gap between layers must fit the widest one.
  // LR: labels sit on horizontal runs between layers, so the gap fits the widest label.
  // TB: they sit on vertical runs, so only the label height matters.
  const layerGap =
    dir === 'LR' ? snapUp(Math.max(72, ...labels.map((t) => (t ? ctx.measure(t, labelFont) + 2 * LABEL.padX + 48 : 0)))) : labels.some(Boolean) ? 80 : 64

  const buildGraph = (order: PortOrder | null): ElkNode => {
    const children: ElkNode[] = []
    for (const g of spec.groups) {
      const members = nodes.filter((n) => n.group === g.id)
      if (!members.length) continue
      children.push({
        id: `group:${g.id}`,
        children: members.map((n) => elkNode(n, order)),
        layoutOptions: { ...ELK_SPACING(layerGap), 'elk.padding': `[top=${SYS.group.top},left=${SYS.group.side},bottom=${SYS.group.bottom},right=${SYS.group.side}]` },
      })
    }
    for (const n of nodes) if (!n.group || !groupIds.has(n.group)) children.push(elkNode(n, order))
    const edges: ElkEdge[] = spec.links.map((l, i) => ({
      id: `e${i}`,
      sources: [order ? `${l.from}.out.${i}` : `${l.from}.out`],
      targets: [order ? `${l.to}.in.${i}` : `${l.to}.in`],
    }))
    return { id: 'root', layoutOptions: ELK_OPTIONS(dir, layerGap), children, edges }
  }

  // Pass 1 finds where nodes land; pass 2 orders each card's ports by the far end's
  // position so edges leave side by side without crossing or sharing a trunk.
  const first = await elk.layout(buildGraph(null))
  const centre = new Map<string, number>()
  const collect = (n: ElkNode) => {
    for (const c of n.children ?? []) {
      if (c.id.startsWith('group:')) collect(c)
      else {
        const a = annex.get(c.id)!
        centre.set(c.id, dir === 'LR' ? (c.y ?? 0) + a.cy + H / 2 : (c.x ?? 0) + a.cx + W / 2)
      }
    }
  }
  collect(first)
  const order: PortOrder = new Map(nodes.map((n) => [n.id, { out: [] as number[], in: [] as number[] }]))
  spec.links.forEach((l, i) => {
    order.get(l.from)?.out.push(i)
    order.get(l.to)?.in.push(i)
  })
  for (const o of order.values()) {
    o.out.sort((a, b) => (centre.get(spec.links[a].to) ?? 0) - (centre.get(spec.links[b].to) ?? 0))
    o.in.sort((a, b) => (centre.get(spec.links[a].from) ?? 0) - (centre.get(spec.links[b].from) ?? 0))
    if (!o.out.length) o.out.push(-1)
    if (!o.in.length) o.in.push(-1)
  }
  const graph = await elk.layout(buildGraph(order))

  /* ---- read positions back (ROOT coordinates: everything is absolute) */
  const placed = new Map<string, { x: number; y: number }>()
  const groupsOut: { id: string; x: number; y: number; w: number; h: number }[] = []
  const walk = (n: ElkNode) => {
    for (const c of n.children ?? []) {
      if (c.id.startsWith('group:')) {
        groupsOut.push({ id: c.id.slice(6), x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 })
        walk(c)
      } else placed.set(c.id, { x: c.x ?? 0, y: c.y ?? 0 })
    }
  }
  walk(graph)

  // Header goes above the graph; measure the graph extent first.
  const graphW = Math.max(...[...placed.entries()].map(([id, p]) => p.x + annex.get(id)!.w), ...groupsOut.map((g) => g.x + g.w))
  const header = layoutHeader(spec, 0, 0, Math.max(graphW, 480), ctx)
  els.push(...header.els)
  boxes.push(...header.boxes)
  warnings.push(...header.warnings)
  const oy = snapUp(header.height + HEADER.below)

  /* ---- groups (drawn first, behind everything; their labels go above the edge lines) */
  const groupLabels: SceneEl[] = []
  const labelEls = new Map<string, SceneEl[]>()
  for (const g of groupsOut) {
    const label = (spec.groups.find((x) => x.id === g.id)?.label ?? g.id).toUpperCase()
    const font = { size: SYS.group.labelSize, weight: 600, tracking: 0.08 }
    const shown = truncate(label, g.w - 2 * SYS.group.side, font, ctx.measure)
    if (shown !== label) warnings.push({ path: `groups.${spec.groups.findIndex((x) => x.id === g.id)}.label`, message: `Group label "${label}" was shortened to fit` })
    els.push({ t: 'rect', x: g.x, y: g.y + oy, w: g.w, h: g.h, r: SYS.group.r, fill: 'groupFill', stroke: 'groupLine' })
    // The label sits on a pad of the group fill, so an edge entering from above passes behind it.
    const lw = snapUp(ctx.measure(shown, font) + 8)
    const pad: SceneEl = { t: 'rect', x: g.x + SYS.group.side - 4, y: g.y + oy + 14, w: lw, h: 20, r: 4, fill: 'groupFill' }
    boxes.push({ role: 'label', owner: `group:${g.id}`, x: g.x + SYS.group.side - 4, y: g.y + oy + 14, w: lw, h: 20 })
    groupLabels.push(pad)
    labelEls.set(`group:${g.id}`, [pad])
    groupLabels.push({
      t: 'text', x: g.x + SYS.group.side, y: g.y + oy + 16, lines: [shown], size: SYS.group.labelSize, lineHeight: 16, weight: 600,
      tracking: 0.08, fill: 'fg3', anchor: 'start', full: shown !== label ? label : undefined,
    })
    labelEls.get(`group:${g.id}`)!.push(groupLabels[groupLabels.length - 1])
    boxes.push({ role: 'group', owner: `group:${g.id}`, x: g.x, y: g.y + oy, w: g.w, h: g.h })
  }

  /* ---- edges (behind cards) */
  // Lines go behind the cards; arrowheads and labels on top of everything.
  const edgeLines: SceneEl[] = []
  const edgeEls: SceneEl[] = []
  const routes: { i: number; owner: string; pts: [number, number][] }[] = []
  for (const [i, e] of (graph.edges ?? []).entries()) {
    const link = spec.links[i]
    const owner = `link:${link.from}>${link.to}`
    for (const sec of e.sections ?? []) {
      const pts: [number, number][] = [
        [sec.startPoint.x, sec.startPoint.y + oy],
        ...(sec.bendPoints ?? []).map((p) => [p.x, p.y + oy] as [number, number]),
        [sec.endPoint.x, sec.endPoint.y + oy],
      ]
      // ELK puts side ports on the outer box, which includes the callout/chip annex.
      // Pull both ends onto the card edge itself (the end segments run along the flow axis).
      const src = placed.get(link.from)
      const dst = placed.get(link.to)
      const ia = 0
      const ib = pts.length - 1
      if (src) {
        const a = annex.get(link.from)!
        const stack = nodes.find((n) => n.id === link.from)?.kind === 'queue' ? SYS.queueOffset : 0
        if (dir === 'LR') pts[ia][0] = src.x + a.cx + W + stack
        else pts[ia][1] = src.y + oy + a.cy + H + stack
      }
      if (dst) {
        const a = annex.get(link.to)!
        if (dir === 'LR') pts[ib][0] = dst.x + a.cx
        else pts[ib][1] = dst.y + oy + a.cy
      }
      const head = 7
      const trim = (from: [number, number], to: [number, number], by: number): [number, number] => {
        const dx = to[0] - from[0]
        const dy = to[1] - from[1]
        const len = Math.hypot(dx, dy) || 1
        return [to[0] - (dx / len) * by, to[1] - (dy / len) * by]
      }
      const end = pts[pts.length - 1]
      const beforeEnd = pts[pts.length - 2]
      const line = pts.slice()
      line[line.length - 1] = trim(beforeEnd, end, head)
      if (link.bidirectional) line[0] = trim(pts[1], pts[0], head)
      edgeLines.push({ t: 'path', d: roundedPath(line, 6), stroke: 'connector', dash: link.style === 'dashed' ? '4 4' : undefined })
      edgeEls.push({ t: 'path', d: arrowhead(end[0], end[1], end[0] - beforeEnd[0], end[1] - beforeEnd[1], head), stroke: 'none', fill: 'connector' })
      if (link.bidirectional)
        edgeEls.push({ t: 'path', d: arrowhead(pts[0][0], pts[0][1], pts[0][0] - pts[1][0], pts[0][1] - pts[1][1], head), stroke: 'none', fill: 'connector' })
      for (let k = 0; k < pts.length - 1; k++) {
        const [ax, ay] = pts[k]
        const [bx, by] = pts[k + 1]
        boxes.push({ role: 'connector', owner, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.max(1, Math.abs(bx - ax)), h: Math.max(1, Math.abs(by - ay)) })
      }
      routes.push({ i, owner, pts })
    }
    if (link.label && labels[i] !== link.label) warnings.push({ path: `links.${i}.label`, message: `Label "${link.label}" was shortened to fit` })
  }
  els.push(...edgeLines, ...groupLabels)

  /* ---- cards and their annexes */
  const nodeRects: Scene['nodes'] = {}
  nodes.forEach((n) => {
    const p = placed.get(n.id)
    if (!p) return
    const a = annex.get(n.id)!
    const x = p.x + a.cx
    const y = p.y + oy + a.cy
    const hi = spec.highlight === n.id
    const t = texts.get(n.id)!
    els.push(...drawFrame(n.kind, x, y, W, H, hi, n.id))
    const textH = t.title.lines.length * SYS.title.lh + (t.sub ? SYS.subGap + t.sub.lines.length * SYS.sub.lh : 0)
    const ty = y + Math.round((H - textH) / 2)
    const icon = ctx.icon(n.icon, n.kind)
    if (icon) els.push({ t: 'icon', x: x + SYS.padX, y: ty + (SYS.title.lh - SYS.icon) / 2, size: SYS.icon, icon, color: hi ? 'accentFg' : 'fg', nodeId: n.id })
    const tx = x + SYS.padX + SYS.icon + SYS.iconGap
    els.push({
      t: 'text', x: tx, y: ty, lines: t.title.lines, size: t.title.size, lineHeight: SYS.title.lh, weight: SYS.title.weight, tracking: SYS.title.tracking,
      fill: hi ? 'accentFg' : 'fg', anchor: 'start', full: t.title.truncated ? n.title : undefined, nodeId: n.id,
    })
    if (t.sub)
      els.push({
        t: 'text', x: tx, y: ty + t.title.lines.length * SYS.title.lh + SYS.subGap, lines: t.sub.lines, size: t.sub.size, lineHeight: SYS.sub.lh,
        weight: SYS.sub.weight, fill: hi ? 'accentFg2' : 'fg2', anchor: 'start', full: t.sub.truncated ? n.subtitle : undefined, nodeId: n.id,
      })
    const extra = n.kind === 'queue' ? SYS.queueOffset : 0
    boxes.push({ role: 'card', owner: n.id, x, y, w: W + extra, h: H + extra })
    nodeRects[n.id] = { x, y, w: W, h: H }

    const ci = spec.callouts.findIndex((c) => c.onNode === n.id)
    if (a.callout) {
      const d =
        dir === 'LR'
          ? drawCallout(a.callout, Math.round(x + W / 2 - a.callout.w / 2), y - CALLOUT.gapToCard - CALLOUT.notch - a.callout.h, Math.round(x + W / 2), y, `callout:${n.id}`, `callouts.${ci}.text`)
          : drawCallout(a.callout, x - SYS.annexGap - CALLOUT.notch - a.callout.w, Math.round(y + H / 2 - a.callout.h / 2), Math.round(y + H / 2), x, `callout:${n.id}`, `callouts.${ci}.text`, 'right')
      els.push(...d.els)
      boxes.push(...d.boxes)
      warnings.push(...d.warnings)
    }
    const si = spec.chips.findIndex((c) => c.underNode === n.id)
    if (a.chips) {
      const d =
        dir === 'LR'
          ? drawChips(a.chips, Math.round(x + W / 2), y + H + extra, `chips:${n.id}`, `chips.${si}`)
          : drawChipColumn(a.chips, x + W + extra, Math.round(y + H / 2), `chips:${n.id}`, `chips.${si}`)
      els.push(...d.els)
      boxes.push(...d.boxes)
      warnings.push(...d.warnings)
    }
  })

  /* ---- group labels: slide right along the top edge until no edge runs through them */
  for (const g of groupsOut) {
    const owner = `group:${g.id}`
    const box = boxes.find((b) => b.role === 'label' && b.owner === owner)
    if (!box) continue
    const lines = boxes.filter((b) => b.role === 'connector')
    const startX = box.x
    for (let dx = 0; startX + dx + box.w <= g.x + g.w - SYS.group.side; dx += 8) {
      if (!lines.some((l) => overlaps({ ...box, x: startX + dx }, l, 4))) {
        if (dx) {
          box.x = startX + dx
          for (const el of labelEls.get(owner) ?? []) if (el.t !== 'path') el.x += dx
        }
        break
      }
    }
  }

  /* ---- edge labels: on the route, at the first spot that collides with nothing */
  const placedLabels: Box[] = []
  for (const r of routes) {
    const text = labels[r.i]
    if (!text || placedLabels.some((b) => b.owner === r.owner)) continue
    const w = snapUp(ctx.measure(text, labelFont) + 2 * LABEL.padX)
    const h = LABEL.h
    const obstacles = boxes.filter((b) => b.owner !== r.owner && b.role !== 'group' && b.role !== 'title')
    const cost = (cx: number, cy: number) => {
      const box: Box = { role: 'label', owner: r.owner, x: cx - w / 2, y: cy - h / 2, w, h }
      return obstacles.filter((o) => overlaps(box, o, o.role === 'connector' ? 0 : 4)).length
    }
    let best: { cx: number; cy: number; c: number; len: number } | null = null
    for (let k = 0; k < r.pts.length - 1; k++) {
      const [ax, ay] = r.pts[k]
      const [bx, by] = r.pts[k + 1]
      const len = Math.hypot(bx - ax, by - ay)
      const horizontal = Math.abs(by - ay) < 0.5
      const span = horizontal ? w : h
      if (len < span + 24) continue
      for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const cx = Math.round(ax + (bx - ax) * t)
        const cy = Math.round(ay + (by - ay) * t)
        // Keep the label clear of the segment ends (bends and arrowheads).
        const along = t * len
        if (along < span / 2 + 8 || len - along < span / 2 + 14) continue
        const c = cost(cx, cy) + (horizontal ? 0 : 0.5)
        if (!best || c < best.c || (c === best.c && len > best.len)) best = { cx, cy, c, len }
        if (c === 0) break
      }
      if (best?.c === 0) break
    }
    if (!best) {
      // Route too short everywhere: centre on the longest segment.
      const segLen = (j: number) => Math.hypot(r.pts[j + 1][0] - r.pts[j][0], r.pts[j + 1][1] - r.pts[j][1])
      let k = 0
      for (let j = 1; j < r.pts.length - 1; j++) if (segLen(j) > segLen(k)) k = j
      best = { cx: Math.round((r.pts[k][0] + r.pts[k + 1][0]) / 2), cy: Math.round((r.pts[k][1] + r.pts[k + 1][1]) / 2), c: 1, len: 0 }
    }
    const drawn = edgeLabel(text, best.cx, best.cy, r.owner, ctx, w + 1)
    edgeEls.push(...drawn.els)
    boxes.push(drawn.box)
    placedLabels.push(drawn.box)
    if (best.c >= 1) warnings.push({ path: `links.${r.i}.label`, message: `Label "${text}" is crowded; consider a shorter label or fewer links` })
  }
  els.push(...edgeEls)

  /* ---- frame */
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.w))
  const maxY = Math.max(...boxes.map((b) => b.y + b.h))
  const scene = { els, boxes, warnings, nodes: nodeRects }
  translateScene(scene, PAD - minX, PAD - minY)
  return { ...scene, width: snapUp(maxX - minX + 2 * PAD), height: snapUp(maxY - minY + 2 * PAD) }
}
