// A laid-out diagram: absolute coordinates and semantic paints, no colours. Both
// templates produce a Scene; one renderer draws it in either theme (spec §4).

import type { ResolvedIcon } from './icons.ts'

export type Paint =
  | 'none'
  | 'bg'
  | 'surface'
  | 'surface2'
  | 'line'
  | 'lineStrong'
  | 'fg'
  | 'fg2'
  | 'fg3'
  | 'connector'
  | 'accent'
  | 'accentFg'
  | 'accentFg2'
  | 'groupFill'
  | 'groupLine'

export type RectEl = {
  t: 'rect'
  x: number
  y: number
  w: number
  h: number
  r: number
  fill: Paint
  stroke?: Paint
  dash?: string
  nodeId?: string
}

export type PathEl = {
  t: 'path'
  d: string
  stroke: Paint
  fill?: Paint
  width?: number
  dash?: string
  nodeId?: string
}

export type TextEl = {
  t: 'text'
  /** Anchor x. */
  x: number
  /** Top of the first line box. */
  y: number
  lines: string[]
  size: number
  lineHeight: number
  weight: number
  fill: Paint
  anchor: 'start' | 'middle' | 'end'
  mono?: boolean
  /** Letter spacing in em. */
  tracking?: number
  upper?: boolean
  /** Full text when it was truncated (rendered as a <title> tooltip). */
  full?: string
  nodeId?: string
}

export type IconEl = { t: 'icon'; x: number; y: number; size: number; icon: ResolvedIcon; color: Paint; nodeId?: string }

export type SceneEl = RectEl | PathEl | TextEl | IconEl

export type BoxRole = 'title' | 'card' | 'callout' | 'stem' | 'chip' | 'bracket' | 'label' | 'connector' | 'loop' | 'group'

/** Bounding boxes of everything placed, used to prove nothing collides. */
export type Box = { role: BoxRole; owner: string; x: number; y: number; w: number; h: number }

export type LayoutWarning = { path: string; message: string }

export type Scene = {
  width: number
  height: number
  els: SceneEl[]
  boxes: Box[]
  warnings: LayoutWarning[]
  /** Node rectangles by id, for hit-testing and selection. */
  nodes: Record<string, { x: number; y: number; w: number; h: number }>
}

/** Snap to the 4px grid. */
export const snap = (v: number) => Math.round(v / 4) * 4
export const snapUp = (v: number) => Math.ceil(v / 4) * 4

export function overlaps(a: Box, b: Box, gap = 0) {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap
}

/** Shift every element and box by (dx, dy). */
export function translateScene(s: Omit<Scene, 'width' | 'height'>, dx: number, dy: number) {
  const movePath = (d: string) => {
    let i = 0
    // Paths only use absolute M/L/H/V/Q/A/Z commands with x,y pairs, written by this module's helpers.
    return d.replace(/([MLHVQAZ])([^MLHVQAZ]*)/g, (_m, cmd: string, args: string) => {
      const nums = args.trim() ? args.trim().split(/[\s,]+/).map(Number) : []
      i++
      let out: number[]
      if (cmd === 'H') out = nums.map((n) => n + dx)
      else if (cmd === 'V') out = nums.map((n) => n + dy)
      else if (cmd === 'A') out = nums.map((n, k) => (k % 7 === 5 ? n + dx : k % 7 === 6 ? n + dy : n))
      else out = nums.map((n, k) => (k % 2 === 0 ? n + dx : n + dy))
      return cmd + out.map(fmt).join(' ')
    })
  }
  for (const el of s.els) {
    if (el.t === 'path') el.d = movePath(el.d)
    else {
      el.x += dx
      el.y += dy
    }
  }
  for (const b of s.boxes) {
    b.x += dx
    b.y += dy
  }
  for (const n of Object.values(s.nodes)) {
    n.x += dx
    n.y += dy
  }
}

/** Compact number formatting for path data. */
export function fmt(n: number) {
  return String(Math.round(n * 100) / 100)
}

/** Polyline through points with rounded corners of radius r (orthogonal segments). */
export function roundedPath(points: [number, number][], r: number): string {
  if (points.length < 2) return ''
  let d = `M${fmt(points[0][0])} ${fmt(points[0][1])}`
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1]
    const [cx, cy] = points[i]
    const [nx, ny] = points[i + 1]
    const inLen = Math.hypot(cx - px, cy - py)
    const outLen = Math.hypot(nx - cx, ny - cy)
    const rr = Math.min(r, inLen / 2, outLen / 2)
    if (rr <= 0.5) {
      d += ` L${fmt(cx)} ${fmt(cy)}`
      continue
    }
    const ax = cx - ((cx - px) / inLen) * rr
    const ay = cy - ((cy - py) / inLen) * rr
    const bx = cx + ((nx - cx) / outLen) * rr
    const by = cy + ((ny - cy) / outLen) * rr
    d += ` L${fmt(ax)} ${fmt(ay)} Q${fmt(cx)} ${fmt(cy)} ${fmt(bx)} ${fmt(by)}`
  }
  const last = points[points.length - 1]
  return d + ` L${fmt(last[0])} ${fmt(last[1])}`
}

/** Filled arrowhead whose tip is at (x, y), pointing in direction (dx, dy). */
export function arrowhead(x: number, y: number, dx: number, dy: number, len = 7, half = 4): string {
  const l = Math.hypot(dx, dy) || 1
  const ux = dx / l
  const uy = dy / l
  const bx = x - ux * len
  const by = y - uy * len
  const p1 = [bx - uy * half, by + ux * half]
  const p2 = [bx + uy * half, by - ux * half]
  return `M${fmt(x)} ${fmt(y)} L${fmt(p1[0])} ${fmt(p1[1])} L${fmt(p2[0])} ${fmt(p2[1])} Z`
}

/** Baseline of line `i` in a text block whose first line box starts at `top`. */
export function baseline(top: number, i: number, size: number, lineHeight: number) {
  // Centre Satoshi's x-height/cap-height band in the line box.
  return top + i * lineHeight + lineHeight / 2 + size * 0.34
}
