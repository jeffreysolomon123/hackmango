// Presenting and exporting: a full-screen slideshow (arrow keys, N for notes, Esc to
// leave) and a hidden copy of every slide that only shows up when printing to PDF.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Deck } from '../../../shared/deck/schemas'
import { cn } from '../../lib/cn'
import { useTicker } from '../../lib/finder-api'
import { SlideView } from './SlideView'
import { mmss } from './util'

export function Present({ deck, start, onClose }: { deck: Deck; start: number; onClose: (at: number) => void }) {
  const [at, setAt] = useState(start)
  const [notes, setNotes] = useState(false)
  const [began] = useState(() => Date.now())
  const now = useTicker(true)
  const box = useRef<HTMLDivElement>(null)
  const last = deck.slides.length - 1
  const atRef = useRef(at)
  useEffect(() => {
    atRef.current = at
  }, [at])

  useEffect(() => {
    const el = box.current
    el?.focus()
    void el?.requestFullscreen?.().catch(() => {})
    // Leaving full screen (Esc, F11) ends the presentation.
    const onFs = () => {
      if (!document.fullscreenElement) onClose(atRef.current)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [onClose])

  const go = (d: number) => setAt((x) => Math.max(0, Math.min(last, x + d)))
  const slide = deck.slides[at]

  return createPortal(
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Presenting ${deck.title}`}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#000] outline-none print:hidden"
      onKeyDown={(e) => {
        if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) go(1)
        else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) go(-1)
        else if (e.key === 'Home') setAt(0)
        else if (e.key === 'End') setAt(last)
        else if (e.key.toLowerCase() === 'n') setNotes((v) => !v)
        else if (e.key === 'Escape') onClose(at)
        else return
        e.preventDefault()
      }}
    >
      <div className="w-full cursor-pointer" style={{ maxWidth: `calc((100vh - ${notes ? '10rem' : '0rem'}) * 16 / 9)` }} onClick={() => go(1)}>
        <SlideView deck={deck} slide={slide} index={at} total={deck.slides.length} />
      </div>
      {notes && (
        <div className="h-40 w-full max-w-[960px] overflow-y-auto px-6 py-4 text-lg text-fg-2">
          {slide.notes || <span className="text-fg-3">No notes for this slide.</span>}
        </div>
      )}
      <p className={cn('pointer-events-none absolute bottom-3 left-4 font-mono text-xs text-fg-3 opacity-60')} aria-live="off">
        {at + 1} / {deck.slides.length} · {mmss((now - began) / 1000)} of {mmss(deck.limitSec)} · N notes · Esc exit
      </p>
    </div>,
    document.body,
  )
}

/** Every slide at 1280×720, hidden on screen; the print stylesheet shows only this (see .deck-print in index.css). */
export function PrintDeck({ deck }: { deck: Deck }) {
  return createPortal(
    <div className="deck-print" aria-hidden>
      {deck.slides.map((s, i) => (
        <SlideView key={s.id} deck={deck} slide={s} index={i} total={deck.slides.length} />
      ))}
    </div>,
    document.body,
  )
}
