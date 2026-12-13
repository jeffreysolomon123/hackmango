// The architecture diagram in a pan-and-zoom frame. Ctrl/⌘ + scroll or the
// buttons zoom around the pointer; drag to move; double-click zooms in; the
// expand button goes full screen. Plain scrolling still scrolls the page.

import { useTheme } from '../../lib/theme'
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, Maximize2, Minimize2, ZoomIn, ZoomOut } from 'lucide-react'
import type { DiagramSpec } from '../../../shared/diagrams/schema'
import { DiagramSvg } from '../../diagrams/DiagramSvg'
import { useScene } from '../../diagrams/useScene'
import { Button, SectionTitle, Skeleton } from '../../components/ui'
import { cn } from '../../lib/cn'

const MIN = 1
const MAX = 5
const STEP = 1.25

type View = { k: number; x: number; y: number }
const FIT: View = { k: 1, x: 0, y: 0 }

/** Keep the zoomed content covering the frame: no panning off into empty space. */
function clamp(v: View, w: number, h: number): View {
  const k = Math.min(MAX, Math.max(MIN, v.k))
  return { k, x: Math.min(0, Math.max(w - w * k, v.x)), y: Math.min(0, Math.max(h - h * k, v.y)) }
}

/** `bare` drops the section title row (the caller supplies its own heading). */
export function ArchitectureViewer({ spec, bare }: { spec: DiagramSpec; bare?: boolean }) {
  // A stable copy in the app's theme, so the layout runs once per plan and theme.
  const { theme } = useTheme()
  const themed = useMemo<DiagramSpec>(() => ({ ...spec, options: { ...spec.options, theme } }), [spec, theme])
  const { scene, error } = useScene(themed)

  const frameRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>(FIT)
  const [full, setFull] = useState(false)
  const drag = useRef<{ id: number; x: number; y: number; vx: number; vy: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  /** Zoom by `factor` around a point in frame coordinates (the centre by default). */
  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const el = frameRef.current
    if (!el) return
    const { width: w, height: h } = el.getBoundingClientRect()
    const cx = px ?? w / 2
    const cy = py ?? h / 2
    setView((v) => {
      const k = Math.min(MAX, Math.max(MIN, v.k * factor))
      const r = k / v.k
      return clamp({ k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r }, w, h)
    })
  }, [])

  // Ctrl/⌘ + wheel (and trackpad pinch, which arrives as ctrl+wheel) zooms. Needs a
  // non-passive listener to stop the browser zooming the whole page.
  useEffect(() => {
    const el = frameRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt, scene])

  // Full screen follows the browser (Esc leaves it); the zoom resets because the frame size changes.
  useEffect(() => {
    const onChange = () => {
      setFull(document.fullscreenElement === frameRef.current?.parentElement)
      setView(FIT)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFull = () => {
    const box = frameRef.current?.parentElement
    if (!box) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.requestFullscreen?.().catch(() => {})
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    if (view.k === 1 || e.button !== 0) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current
    const el = frameRef.current
    if (!d || d.id !== e.pointerId || !el) return
    const { width: w, height: h } = el.getBoundingClientRect()
    setView((v) => clamp({ k: v.k, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }, w, h))
  }
  const endDrag = () => {
    drag.current = null
    setDragging(false)
  }

  const pct = Math.round(view.k * 100)

  return (
    <section aria-label="Architecture">
      {!bare && (
      <SectionTitle
        meta={
          <span className="flex items-baseline gap-4">
            <span className="hidden md:inline">Ctrl + scroll or the buttons to zoom · drag to move</span>
            <Link to="/diagrams?from=blueprint" className="inline-flex items-center gap-1 text-fg-2 hover:text-fg">
              Open in Diagrams <ArrowUpRight size={12} strokeWidth={2} aria-hidden />
            </Link>
          </span>
        }
      >
        Architecture
      </SectionTitle>
      )}
      <div className={cn('relative overflow-hidden rounded-md border border-line bg-bg', full && 'flex flex-col rounded-none border-0')}>
        {scene ? (
          <>
            <div
              ref={frameRef}
              tabIndex={0}
              role="group"
              aria-label="Architecture diagram. Plus and minus keys zoom, 0 fits it to the frame."
              className={cn(
                'relative w-full touch-none overflow-hidden outline-none select-none focus-visible:ring-1 focus-visible:ring-line-strong',
                full ? 'flex-1' : 'max-h-[70vh]',
                view.k > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
              )}
              style={full ? undefined : { aspectRatio: `${scene.width} / ${scene.height}` }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onDoubleClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                if (view.k >= MAX) setView(FIT)
                else zoomAt(2, e.clientX - r.left, e.clientY - r.top)
              }}
              onKeyDown={(e) => {
                if (e.key === '+' || e.key === '=') zoomAt(STEP)
                else if (e.key === '-' || e.key === '_') zoomAt(1 / STEP)
                else if (e.key === '0') setView(FIT)
                else return
                e.preventDefault()
              }}
            >
              <div
                className={cn('absolute inset-0 origin-top-left', !dragging && 'transition-transform duration-[var(--dur-fast)] ease-out')}
                style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
              >
                <DiagramSvg spec={themed} scene={scene} width="100%" className="block h-full" />
              </div>
            </div>
            <div className="absolute right-2 bottom-2 flex items-center gap-0.5 rounded-md border border-line bg-surface-1/90 p-0.5 shadow-hi">
              <Button size="sm" variant="ghost" iconOnly icon={ZoomOut} aria-label="Zoom out" disabled={view.k <= MIN} onClick={() => zoomAt(1 / STEP)} />
              <button
                type="button"
                onClick={() => setView(FIT)}
                className="h-7 min-w-12 cursor-pointer rounded-sm px-1 text-xs text-fg-2 tabular-nums hover:bg-surface-2 hover:text-fg"
                aria-label="Fit to frame"
                title="Fit to frame"
              >
                {pct}%
              </button>
              <Button size="sm" variant="ghost" iconOnly icon={ZoomIn} aria-label="Zoom in" disabled={view.k >= MAX} onClick={() => zoomAt(STEP)} />
              <span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
              <Button size="sm" variant="ghost" iconOnly icon={full ? Minimize2 : Maximize2} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={toggleFull} />
            </div>
          </>
        ) : error ? (
          <p className="p-4 text-sm text-fg-3">The diagram could not be drawn: {error}</p>
        ) : (
          <Skeleton className="h-72 w-full" />
        )}
      </div>
    </section>
  )
}
