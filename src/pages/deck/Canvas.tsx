// The editor stage: the slide with its elements made interactive. Click to select,
// drag to move (snapping to the slide's centre, margins and other elements), drag a
// handle to resize (corners keep the proportions of pictures and scale text), double-
// click text to type in place, drop or double-click to place pictures.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Deck, DeckSlide, SlideElement, TextElement } from '../../../shared/deck/schemas'
import { cn } from '../../lib/cn'
import { boxStyle, textStyle } from './slide-style'
import { ElementView, SlideFrame } from './SlideView'

type Box = { x: number; y: number; w: number; h: number }
type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const SNAP_X = 0.8 // % of the width
const SNAP_Y = SNAP_X * (16 / 9) // the same distance in % of the height
const MIN = 1.5

type Guides = { x: number[]; y: number[] }

/** Snaps a moving box's edges and centre to the targets; returns the offset to apply and the guides to draw. */
function snapMove(b: Box, xs: number[], ys: number[]) {
  const pick = (vals: number[], targets: number[], thr: number) => {
    let best: { d: number; t: number } | null = null
    for (const v of vals)
      for (const t of targets) {
        const d = t - v
        if (Math.abs(d) < thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t }
      }
    return best
  }
  const sx = pick([b.x, b.x + b.w / 2, b.x + b.w], xs, SNAP_X)
  const sy = pick([b.y, b.y + b.h / 2, b.y + b.h], ys, SNAP_Y)
  return { dx: sx?.d ?? 0, dy: sy?.d ?? 0, guides: { x: sx ? [sx.t] : [], y: sy ? [sy.t] : [] } }
}

function snapValue(v: number, targets: number[], thr: number) {
  let best = v
  for (const t of targets) if (Math.abs(t - v) < thr && Math.abs(t - v) < Math.abs(best - v || Infinity)) best = t
  return best
}

function resize(start: Box, h: Handle, dx: number, dy: number, keepRatio: boolean): Box {
  let { x, y, w, h: ht } = start
  if (keepRatio && h.length === 2) {
    const ratio = start.w / start.h
    const nw = Math.max(MIN, h.includes('e') ? start.w + dx : start.w - dx)
    const nh = nw / ratio
    return { x: h.includes('w') ? start.x + start.w - nw : start.x, y: h.includes('n') ? start.y + start.h - nh : start.y, w: nw, h: nh }
  }
  if (h.includes('e')) w = Math.max(MIN, start.w + dx)
  if (h.includes('w')) {
    w = Math.max(MIN, start.w - dx)
    x = start.x + start.w - w
  }
  if (h.includes('s')) ht = Math.max(MIN, start.h + dy)
  if (h.includes('n')) {
    ht = Math.max(MIN, start.h - dy)
    y = start.y + start.h - ht
  }
  return { x, y, w, h: ht }
}

const round = (n: number) => Math.round(n * 100) / 100

/** Types into a text element in place. Uncontrolled, so the caret never jumps. */
function TextEditor({ e, onDone }: { e: TextElement; onDone: (text: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.innerText = e.text
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    // Only on mount: the text is the editor's until it is done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div
      ref={ref}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label="Slide text"
      className="deck-text-editing size-full cursor-text break-words whitespace-pre-wrap outline-none"
      style={textStyle(e)}
      onPointerDown={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => {
        ev.stopPropagation()
        if (ev.key === 'Escape') (ev.currentTarget as HTMLDivElement).blur()
      }}
      onBlur={(ev) => onDone(ev.currentTarget.innerText.replace(/\n$/, ''))}
    />
  )
}

export function Canvas({
  deck,
  slide,
  index,
  selected,
  editing,
  onSelect,
  onEditing,
  onBegin,
  onLive,
  onCommit,
  onDropFiles,
  onPickImage,
}: {
  deck: Deck
  slide: DeckSlide
  index: number
  selected: string | null
  editing: string | null
  onSelect: (id: string | null) => void
  onEditing: (id: string | null) => void
  /** A gesture starts: remember the deck for undo. */
  onBegin: () => void
  /** Mid-gesture update (no undo step). */
  onLive: (id: string, patch: Partial<SlideElement>) => void
  /** A finished change (its own undo step). */
  onCommit: (id: string, patch: Partial<SlideElement>) => void
  onDropFiles: (files: File[], at: { x: number; y: number }, targetId: string | null) => void
  onPickImage: (id: string) => void
}) {
  const frame = useRef<HTMLDivElement>(null)
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] })
  const [dropping, setDropping] = useState(false)
  const gesture = useRef<{ id: string; kind: 'move' | Handle; px: number; py: number; start: Box; size?: number; moved: boolean } | null>(null)

  const sel = slide.elements.find((e) => e.id === selected) ?? null

  const pct = (dxPx: number, dyPx: number) => {
    const r = frame.current!.getBoundingClientRect()
    return { dx: (dxPx / r.width) * 100, dy: (dyPx / r.height) * 100 }
  }

  const targets = (id: string) => {
    const others = slide.elements.filter((e) => e.id !== id)
    return {
      xs: [0, 50, 100, 6.5, 93.5, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])],
      ys: [0, 50, 100, 7, 93, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])],
    }
  }

  /** Commits the text being typed. Its editor saves on blur, and unmounting it first would lose the text. */
  const finishTyping = () => frame.current?.querySelector<HTMLElement>('.deck-text-editing')?.blur()

  const begin = (ev: ReactPointerEvent, e: SlideElement, kind: 'move' | Handle) => {
    if (ev.button !== 0) return
    ev.stopPropagation()
    ev.preventDefault()
    finishTyping()
    ;(ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId)
    onSelect(e.id)
    gesture.current = { id: e.id, kind, px: ev.clientX, py: ev.clientY, start: { x: e.x, y: e.y, w: e.w, h: e.h }, size: e.type === 'text' ? e.size : undefined, moved: false }
  }

  const move = (ev: ReactPointerEvent) => {
    const g = gesture.current
    if (!g) return
    const { dx, dy } = pct(ev.clientX - g.px, ev.clientY - g.py)
    if (!g.moved) {
      if (Math.abs(ev.clientX - g.px) + Math.abs(ev.clientY - g.py) < 3) return
      g.moved = true
      onBegin()
    }
    const { xs, ys } = targets(g.id)
    if (g.kind === 'move') {
      const b = { ...g.start, x: g.start.x + dx, y: g.start.y + dy }
      const s = ev.altKey ? { dx: 0, dy: 0, guides: { x: [], y: [] } } : snapMove(b, xs, ys)
      setGuides(s.guides)
      onLive(g.id, { x: round(b.x + s.dx), y: round(b.y + s.dy) })
      return
    }
    const el = slide.elements.find((x) => x.id === g.id)
    const corner = g.kind.length === 2
    const keep = el?.type === 'image' || el?.type === 'text' ? corner !== ev.shiftKey : ev.shiftKey && corner
    let b = resize(g.start, g.kind, dx, dy, keep)
    if (!ev.altKey && !keep) {
      // Snap the edges that move.
      const right = snapValue(b.x + b.w, xs, SNAP_X)
      const bottom = snapValue(b.y + b.h, ys, SNAP_Y)
      if (g.kind.includes('e')) b = { ...b, w: Math.max(MIN, right - b.x) }
      if (g.kind.includes('s')) b = { ...b, h: Math.max(MIN, bottom - b.y) }
      if (g.kind.includes('w')) {
        const left = snapValue(b.x, xs, SNAP_X)
        b = { ...b, w: Math.max(MIN, b.x + b.w - left), x: left }
      }
      if (g.kind.includes('n')) {
        const top = snapValue(b.y, ys, SNAP_Y)
        b = { ...b, h: Math.max(MIN, b.y + b.h - top), y: top }
      }
    }
    const patch: Partial<TextElement> = { x: round(b.x), y: round(b.y), w: round(b.w), h: round(b.h) }
    // Dragging a text box's corner scales the text with it, like a picture.
    if (el?.type === 'text' && keep && g.size) patch.size = Math.max(0.4, Math.min(40, round((g.size * b.w) / g.start.w)))
    onLive(g.id, patch)
  }

  const end = () => {
    gesture.current = null
    setGuides({ x: [], y: [] })
  }

  const dropAt = (ev: React.DragEvent) => {
    const r = frame.current!.getBoundingClientRect()
    return { x: ((ev.clientX - r.left) / r.width) * 100, y: ((ev.clientY - r.top) / r.height) * 100 }
  }

  return (
    <SlideFrame
      frameRef={frame}
      deck={deck}
      slide={slide}
      index={index}
      total={deck.slides.length}
      className={cn('select-none', dropping && 'outline-2 outline-offset-2 outline-[rgb(232_141_204)]')}
      onPointerDown={(ev) => {
        if (ev.target === ev.currentTarget || !(ev.target as HTMLElement).closest('[data-el]')) {
          finishTyping()
          onSelect(null)
          onEditing(null)
        }
      }}
      onDragOver={(ev) => {
        if (![...ev.dataTransfer.types].includes('Files')) return
        ev.preventDefault()
        setDropping(true)
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(ev) => {
        setDropping(false)
        const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
        if (!files.length) return
        ev.preventDefault()
        const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-el]')?.dataset.el ?? null
        onDropFiles(files, dropAt(ev), target)
      }}
    >
      {slide.elements.map((e) => (
        <div
          key={e.id}
          data-el={e.id}
          style={{ ...boxStyle(e), opacity: 1 }}
          className={cn('deck-el', editing === e.id ? 'cursor-text' : 'cursor-move', selected === e.id && 'deck-el-selected')}
          onPointerDown={(ev) => editing !== e.id && begin(ev, e, 'move')}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onDoubleClick={(ev) => {
            ev.stopPropagation()
            if (e.type === 'text') onEditing(e.id)
            else if (e.type === 'image') onPickImage(e.id)
          }}
        >
          {editing === e.id && e.type === 'text' ? (
            <div className="size-full" style={{ opacity: e.opacity }}>
              <TextEditor
                e={e}
                onDone={(text) => {
                  onEditing(null)
                  if (text !== e.text) onCommit(e.id, { text })
                }}
              />
            </div>
          ) : (
            <ElementView e={{ ...e, x: 0, y: 0, w: 100, h: 100 }} editor />
          )}
        </div>
      ))}

      {/* selection box and handles, above everything */}
      {sel && editing !== sel.id && (
        <div className="pointer-events-none absolute" style={{ left: `${sel.x}%`, top: `${sel.y}%`, width: `${sel.w}%`, height: `${sel.h}%` }}>
          <div className="absolute inset-0 border-[1.5px] border-[rgb(232_141_204)]" />
          {HANDLES.map((h) => (
            <span
              key={h}
              data-handle={h}
              className="deck-handle pointer-events-auto"
              onPointerDown={(ev) => begin(ev, sel, h)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
          ))}
        </div>
      )}

      {guides.x.map((x) => (
        <span key={`x${x}`} className="pointer-events-none absolute inset-y-0 w-px bg-[rgb(232_141_204)]" style={{ left: `${x}%` }} />
      ))}
      {guides.y.map((y) => (
        <span key={`y${y}`} className="pointer-events-none absolute inset-x-0 h-px bg-[rgb(232_141_204)]" style={{ top: `${y}%` }} />
      ))}
    </SlideFrame>
  )
}
