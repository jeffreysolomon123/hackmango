// The deck editor, a small Canva: slides on the left (drag to reorder), the slide in
// the middle (drag, resize and type on it), design on the right (element, slide,
// theme), speaker notes under the slide, and the deck chat floating bottom right.
// Every change is an undo step; edits save themselves.

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AlertTriangle, ArrowDown, ArrowUp, Copy, FileDown, LayoutTemplate, Play, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { DeckEdit } from '../../../shared/deck/chat'
import { applyDeckEdit } from '../../../shared/deck/edit'
import { compileSlide, imageEl, shapeEl, SLIDE_TEMPLATES, textEl } from '../../../shared/deck/layout'
import { themeFromPreset, type Color, type Deck, type DeckSlide, type DeckTheme, type SlideElement } from '../../../shared/deck/schemas'
import { deckCalls } from '../../../shared/tokens'
import { Button, Field, Input, Textarea, TokenEstimate, Tooltip } from '../../components/ui'
import { Segmented } from '../../components/ui/Segmented'
import { errorMessage } from '../../lib/api'
import { deckApi } from '../../lib/deck-api'
import { loadDeckFonts } from '../../lib/deck-fonts'
import { cn } from '../../lib/cn'
import { Canvas } from './Canvas'
import { Menu, MenuItem } from './controls'
import { DeckChat } from './DeckChat'
import { Inspector, type Arrange, type InspectorTab } from './Inspector'
import { Present, PrintDeck } from './Present'
import { slideText } from './slide-style'
import { SlideView } from './SlideView'
import { Toolbar, type Insert } from './Toolbar'
import { mmss, printDeck } from './util'

const LAYOUT_LABEL: Record<DeckSlide['layout'], string> = {
  title: 'Title',
  statement: 'Statement',
  stat: 'Big number',
  bullets: 'Bullets',
  steps: 'How it works',
  demo: 'Live demo',
  media: 'Screenshot',
  compare: 'Compare',
  close: 'Close',
  blank: 'Free',
}

const WORDS_PER_SEC = 2.5
const MAX_HISTORY = 120
const COALESCE_MS = 800
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
/** Wall-clock ms, for coalescing undo steps (only ever called from event handlers). */
const clockMs = () => Date.now()
const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

type SaveState = 'saved' | 'dirty' | 'saving' | 'error'
type Mode = 'slides' | 'script'

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/** A new element for the toolbar's insert menu, centred unless a point is given. */
function newElement(i: Exclude<Insert, { kind: 'upload' }>): SlideElement {
  const id = uid('e')
  switch (i.kind) {
    case 'heading':
      return textEl(id, { x: 12, y: 38, w: 76, h: 16, text: 'Add a heading', size: 4.6, weight: 700, font: 'heading', lineHeight: 1.1 })
    case 'subheading':
      return textEl(id, { x: 12, y: 44, w: 76, h: 9, text: 'Add a subheading', size: 2.6, weight: 600, font: 'heading' })
    case 'body':
      return textEl(id, { x: 12, y: 44, w: 60, h: 12, text: 'Add some text', size: 1.8, lineHeight: 1.4 })
    case 'list':
      return textEl(id, { x: 12, y: 36, w: 60, h: 26, text: 'First point\nSecond point\nThird point', size: 2, list: 'bullet', lineHeight: 1.55 })
    case 'rect':
      return shapeEl(id, { x: 40, y: 32, w: 20, h: 35.5, shape: 'rect' })
    case 'rounded':
      return shapeEl(id, { x: 35, y: 35, w: 30, h: 30, shape: 'rect', fill: 'surface', radius: 1.5 })
    case 'circle':
      return shapeEl(id, { x: 42.5, y: 36.7, w: 15, h: 26.7, shape: 'ellipse' })
    case 'line':
      return shapeEl(id, { x: 35, y: 49.6, w: 30, h: 0.8, shape: 'line', fill: 'text' })
    case 'placeholder':
      return imageEl(id, { x: 30, y: 18, w: 40, h: 64, radius: 1, alt: 'Picture' })
    case 'url':
    default:
      return imageEl(id, { x: 25, y: 15, w: 50, h: 70, src: 'url' in i ? i.url : '', fit: 'contain' })
  }
}

/** The natural size of a picture, to give its frame the right proportions. */
const naturalSize = (src: string) =>
  new Promise<{ w: number; h: number } | null>((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => resolve(null)
    img.src = src
  })

/** A frame of width `w`% with the picture's proportions, kept on the slide. */
function frameFor(size: { w: number; h: number } | null, at?: { x: number; y: number }) {
  let w = 44
  let h = size ? (w * (size.h / size.w) * 16) / 9 : 60
  if (h > 80) {
    w = (w * 80) / h
    h = 80
  }
  const cx = at?.x ?? 50
  const cy = at?.y ?? 50
  return { x: Math.max(0, Math.min(100 - w, cx - w / 2)), y: Math.max(0, Math.min(100 - h, cy - h / 2)), w, h }
}

export function DeckBuilder({ initial, stale, notice, onRedraft }: { initial: Deck; stale: boolean; notice: string | null; onRedraft: () => Promise<void> }) {
  const [deck, setDeck] = useState(initial)
  const [at, setAt] = useState(0)
  const [sel, setSel] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [tab, setTab] = useState<InspectorTab>('slide')
  const [mode, setMode] = useState<Mode>('slides')
  const [presenting, setPresenting] = useState(false)
  const [save, setSave] = useState<SaveState>('saved')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [redrafting, setRedrafting] = useState(false)
  const [hist, setHist] = useState({ undo: 0, redo: 0 })
  const [dragSlide, setDragSlide] = useState<number | null>(null)
  const [snapshots, setSnapshots] = useState<Record<string, Deck>>({})

  const deckRef = useRef(deck)
  const past = useRef<Deck[]>([])
  const future = useRef<Deck[]>([])
  const lastKey = useRef<{ key: string; at: number } | null>(null)
  const clipboard = useRef<SlideElement | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const imageTarget = useRef<{ id: string | null; at?: { x: number; y: number } }>({ id: null })

  useEffect(() => {
    deckRef.current = deck
  }, [deck])
  useEffect(() => loadDeckFonts(), [])

  const index = Math.min(at, deck.slides.length - 1)
  const slide = deck.slides[index]
  const element = slide.elements.find((e) => e.id === sel) ?? null
  const total = deck.slides.reduce((a, s) => a + s.seconds, 0)
  const over = total > deck.limitSec

  /* ---------------------------------------------------------------- history */

  const syncHist = () => setHist({ undo: past.current.length, redo: future.current.length })
  /** Remembers the deck for undo. Rapid changes with the same key (a colour drag, a stepper) are one step. */
  const remember = (key?: string) => {
    const t = clockMs()
    if (key && lastKey.current?.key === key && t - lastKey.current.at < COALESCE_MS) {
      lastKey.current.at = t
      return
    }
    lastKey.current = key ? { key, at: t } : null
    past.current.push(deckRef.current)
    if (past.current.length > MAX_HISTORY) past.current.shift()
    future.current = []
    syncHist()
  }
  const commit = (fn: (d: Deck) => Deck, key?: string) => {
    remember(key)
    setDeck(fn)
    setSave('dirty')
  }
  const live = (fn: (d: Deck) => Deck) => {
    setDeck(fn)
    setSave('dirty')
  }
  const undo = () => {
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(deckRef.current)
    lastKey.current = null
    setDeck(prev)
    setSave('dirty')
    setEditing(null)
    syncHist()
  }
  const redo = () => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(deckRef.current)
    lastKey.current = null
    setDeck(next)
    setSave('dirty')
    syncHist()
  }

  /* ---------------------------------------------------------------- saving */

  useEffect(() => {
    if (save !== 'dirty') return
    const t = window.setTimeout(async () => {
      setSave('saving')
      try {
        await deckApi.save(deck)
        setSaveError(null)
        setSave((s) => (s === 'saving' ? 'saved' : s))
      } catch (e) {
        setSaveError(errorMessage(e))
        setSave('error')
      }
    }, 700)
    return () => window.clearTimeout(t)
  }, [deck, save])

  const pending = useRef<Deck | null>(null)
  useEffect(() => {
    pending.current = save === 'dirty' ? deck : null
  }, [deck, save])
  useEffect(
    () => () => {
      if (pending.current) void deckApi.save(pending.current).catch(() => {})
    },
    [],
  )
  /** Saves now (the chat reads the saved deck). */
  const flush = useCallback(async () => {
    await deckApi.save(deckRef.current)
    setSave((s) => (s === 'dirty' ? 'saved' : s))
  }, [])

  /* ---------------------------------------------------------------- edits */

  const onSlide = (fn: (s: DeckSlide) => DeckSlide, key?: string, history = true) =>
    (history ? commit : (f: (d: Deck) => Deck) => live(f))((d) => ({ ...d, slides: d.slides.map((s, i) => (i === index ? fn(s) : s)) }), key)
  const patchEl = (id: string, p: Partial<SlideElement>, history = true) =>
    onSlide((s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? ({ ...e, ...p } as SlideElement) : e)) }), `el:${id}:${Object.keys(p).sort().join()}`, history)
  const addEl = (e: SlideElement) => {
    onSlide((s) => ({ ...s, elements: [...s.elements, e] }))
    setSel(e.id)
    setTab('element')
    if (e.type === 'text') setEditing(e.id)
  }
  const removeEl = (id: string) => {
    onSlide((s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) }))
    setSel(null)
    setEditing(null)
  }
  const duplicateEl = (id: string) => {
    const e = slide.elements.find((x) => x.id === id)
    if (!e) return
    addEl({ ...e, id: uid('e'), x: e.x + 2, y: e.y + 3 })
    setEditing(null)
  }
  const arrange = (id: string, a: Arrange) =>
    onSlide((s) => {
      const els = s.elements.slice()
      const i = els.findIndex((e) => e.id === id)
      if (i < 0) return s
      const [e] = els.splice(i, 1)
      const to = a === 'front' ? els.length : a === 'back' ? 0 : a === 'forward' ? Math.min(els.length, i + 1) : Math.max(0, i - 1)
      els.splice(to, 0, e)
      return { ...s, elements: els }
    })

  const goTo = (i: number) => {
    setAt(i)
    setSel(null)
    setEditing(null)
  }
  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= deck.slides.length || from === to) return
    commit((d) => {
      const slides = d.slides.slice()
      const [s] = slides.splice(from, 1)
      slides.splice(to, 0, s)
      return { ...d, slides }
    })
    goTo(to)
  }
  const insertSlide = (s: DeckSlide) => {
    commit((d) => ({ ...d, slides: [...d.slides.slice(0, index + 1), s, ...d.slides.slice(index + 1)] }))
    goTo(index + 1)
  }
  const removeSlide = () => {
    if (deck.slides.length < 2) return
    commit((d) => ({ ...d, slides: d.slides.filter((_, i) => i !== index) }))
    goTo(Math.max(0, index - 1))
  }
  const setTheme = (theme: DeckTheme, key = 'theme') => commit((d) => ({ ...d, theme }), key)

  /* ---------------------------------------------------------------- pictures */

  const placePicture = async (file: Blob, target: { id: string | null; at?: { x: number; y: number } }) => {
    setActionError(null)
    try {
      const src = await deckApi.upload(file)
      const current = deckRef.current.slides[index]
      const frame = target.id ? current.elements.find((e) => e.id === target.id) : null
      if (frame?.type === 'image') patchEl(frame.id, { src })
      else addEl(imageEl(uid('e'), { ...frameFor(await naturalSize(src), target.at), src }))
    } catch (e) {
      setActionError(errorMessage(e))
    }
  }
  const pickPicture = (id: string | null, atPoint?: { x: number; y: number }) => {
    imageTarget.current = { id, at: atPoint }
    fileInput.current?.click()
  }

  const insert = async (i: Insert) => {
    if (i.kind === 'upload') return pickPicture(null)
    if (i.kind === 'url') {
      const size = await naturalSize(i.url)
      return addEl(imageEl(uid('e'), { ...frameFor(size), src: i.url, fit: 'cover' }))
    }
    addEl(newElement(i))
  }

  // Paste a picture from the clipboard, or an element copied with Ctrl+C.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (presenting || mode !== 'slides' || isTyping(e.target)) return
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (file) {
        e.preventDefault()
        void placePicture(file, { id: element?.type === 'image' && !element.src ? element.id : null })
      } else if (clipboard.current) {
        e.preventDefault()
        addEl({ ...clipboard.current, id: uid('e'), x: clipboard.current.x + 2, y: clipboard.current.y + 3 })
        setEditing(null)
      }
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  })

  /* ---------------------------------------------------------------- keyboard */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (presenting || mode !== 'slides' || isTyping(e.target)) return
      if ((e.target as HTMLElement).closest?.('[role="dialog"]')) return
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && k === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (e.key === 'PageDown') return goTo(Math.min(deck.slides.length - 1, index + 1))
      if (e.key === 'PageUp') return goTo(Math.max(0, index - 1))
      if (!element) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        removeEl(element.id)
      } else if (e.key === 'Escape') setSel(null)
      else if (e.key === 'Enter' && element.type === 'text') {
        e.preventDefault()
        setEditing(element.id)
      } else if (mod && k === 'd') {
        e.preventDefault()
        duplicateEl(element.id)
      } else if (mod && k === 'c') clipboard.current = element
      else if (e.key === ']') arrange(element.id, e.shiftKey ? 'front' : 'forward')
      else if (e.key === '[') arrange(element.id, e.shiftKey ? 'back' : 'backward')
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 2 : 0.5
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        patchEl(element.id, { x: Math.round((element.x + dx) * 100) / 100, y: Math.round((element.y + dy) * 100) / 100 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /* ----------------------------------------------------------------- chat */

  const applyEdit = (e: DeckEdit) => {
    // An edit can land while the team is typing on a slide: keep that text first.
    flushSync(() => document.querySelector<HTMLElement>('.deck-text-editing')?.blur())
    setSnapshots((s) => ({ ...s, [e.id]: deckRef.current }))
    commit((d) => applyDeckEdit(d, e))
    setSel(null)
    setEditing(null)
  }
  const undoEdit = (id: string) => {
    const snap = snapshots[id]
    if (!snap) return
    commit(() => snap)
    setSnapshots((s) => {
      const { [id]: _drop, ...rest } = s
      return rest
    })
    goTo(Math.min(index, snap.slides.length - 1))
  }

  const closePresent = useCallback((n: number) => {
    setPresenting(false)
    setAt(n)
  }, [])

  const banner = saveError ?? actionError ?? (notice ? `The last redraft did not finish: ${notice} This is your saved deck.` : stale ? 'The blueprint changed after this deck was drafted. Ask in Chat to update it, redraft it, or keep editing this one.' : null)

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-4 border-b border-line px-4">
        <h1 className="shrink-0 text-base font-bold tracking-tight">Deck</h1>
        <input
          aria-label="Deck title"
          value={deck.title}
          onChange={(e) => commit((d) => ({ ...d, title: e.target.value || ' ' }), 'title')}
          className="hidden min-w-0 rounded-sm bg-transparent px-1 text-sm text-fg-2 outline-none hover:bg-surface-2 focus:bg-surface-2 @3xl:block"
        />
        <Segmented
          label="View"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'slides', label: 'Design' },
            { value: 'script', label: 'Script' },
          ]}
        />
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="hidden text-xs text-fg-3 @2xl:block" role="status">
            {save === 'saved' ? 'Saved' : save === 'error' ? <span className="text-err">Not saved</span> : 'Saving…'}
          </span>
          <Tooltip content={over ? `${Math.round(total - deck.limitSec)}s over the time limit` : `${Math.round(deck.limitSec - total)}s spare`} placement="bottom">
            <span tabIndex={0} className={cn('rounded-sm font-mono text-xs', over ? 'text-err' : 'text-fg-2')}>
              {mmss(total)} / {mmss(deck.limitSec)}
            </span>
          </Tooltip>
          {confirming ? (
            <span className="flex items-center gap-1.5">
              <span className="hidden text-xs text-fg-2 @2xl:block">Replace this deck?</span>
              <TokenEstimate calls={deckCalls()} className="hidden @2xl:block" />
              <Button
                size="sm"
                variant="danger"
                loading={redrafting}
                onClick={async () => {
                  setRedrafting(true)
                  try {
                    await onRedraft()
                  } catch (e) {
                    setSaveError(errorMessage(e))
                    setRedrafting(false)
                    setConfirming(false)
                  }
                }}
              >
                Redraft
              </Button>
              <Button size="sm" variant="ghost" disabled={redrafting} onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <>
              <Tooltip content="Draft a new deck from the blueprint" placement="bottom">
                <Button size="sm" variant="ghost" iconOnly icon={RotateCcw} aria-label="Redraft the deck" onClick={() => setConfirming(true)} />
              </Tooltip>
              <Tooltip content='Choose "Save as PDF" in the print dialog' placement="bottom">
                <Button size="sm" icon={FileDown} onClick={() => void printDeck(deck.title)}>
                  PDF
                </Button>
              </Tooltip>
              <Button size="sm" variant="primary" icon={Play} onClick={() => setPresenting(true)}>
                Present
              </Button>
            </>
          )}
        </div>
      </header>

      {banner && (
        <p className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2 text-sm text-fg-2" role="status">
          <AlertTriangle size={14} strokeWidth={1.75} className={cn('shrink-0', saveError || actionError || notice ? 'text-err' : 'text-warn')} aria-hidden />
          {banner}
        </p>
      )}

      {mode === 'script' ? (
        <Script
          deck={deck}
          onLimit={(limitSec) => commit((d) => ({ ...d, limitSec }), 'limit')}
          onPick={(i) => {
            goTo(i)
            setMode('slides')
          }}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* filmstrip: click to open, drag to reorder */}
          <nav className="hidden w-44 shrink-0 flex-col border-r border-line @2xl:flex" aria-label="Slides">
            <ol className="min-h-0 flex-1 overflow-y-auto p-2">
              {deck.slides.map((s, i) => (
                <li
                  key={s.id}
                  draggable
                  onDragStart={(e) => {
                    setDragSlide(i)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragOver={(e) => dragSlide !== null && e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (dragSlide !== null) moveSlide(dragSlide, i)
                    setDragSlide(null)
                  }}
                  onDragEnd={() => setDragSlide(null)}
                  className={cn(dragSlide === i && 'opacity-40')}
                >
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={i === index ? 'true' : undefined}
                    aria-label={`Slide ${i + 1}: ${slideText(s)[0] ?? LAYOUT_LABEL[s.layout]}`}
                    className="group grid w-full cursor-pointer grid-cols-[18px_minmax(0,1fr)] gap-x-1.5 rounded-sm p-1.5 text-left"
                  >
                    <span className={cn('pt-0.5 text-xs tabular-nums', i === index ? 'text-fg' : 'text-fg-3')}>{i + 1}</span>
                    <span className={cn('pointer-events-none block overflow-hidden rounded-sm border transition-colors duration-[var(--dur-fast)]', i === index ? 'border-[rgb(232_141_204)]' : 'border-line group-hover:border-line-strong')}>
                      <SlideView deck={deck} slide={s} index={i} total={deck.slides.length} />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="shrink-0 border-t border-line p-2">
              <Menu up trigger={(toggle) => <Button size="sm" variant="ghost" icon={Plus} className="w-full" onClick={toggle}>Add slide</Button>}>
                {(close) =>
                  SLIDE_TEMPLATES.map((t) => (
                    <MenuItem
                      key={t.id}
                      icon={LayoutTemplate}
                      label={t.label}
                      onClick={() => {
                        const id = uid('s')
                        insertSlide(t.content ? compileSlide(t.content, id, { deckTitle: deck.title }) : { id, layout: 'blank', background: null, notes: '', seconds: 15, elements: [] })
                        close()
                      }}
                    />
                  ))
                }
              </Menu>
            </div>
          </nav>

          {/* stage */}
          <section className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-surface-0/40 px-6 py-4" aria-label={`Slide ${index + 1}`}>
            <div className="mx-auto flex w-full max-w-[min(100%,calc((100vh-330px)*16/9))] min-w-[420px] flex-col gap-3">
              <Toolbar
                theme={deck.theme}
                element={element}
                canUndo={hist.undo > 0}
                canRedo={hist.redo > 0}
                onUndo={undo}
                onRedo={redo}
                onInsert={(i) => void insert(i)}
                onPatch={(p) => element && patchEl(element.id, p)}
                onDelete={() => element && removeEl(element.id)}
                onReplaceImage={() => element && pickPicture(element.id)}
              />
              <div className="overflow-visible rounded-md shadow-pop ring-1 ring-line-strong">
                <Canvas
                  deck={deck}
                  slide={slide}
                  index={index}
                  selected={sel}
                  editing={editing}
                  onSelect={(id) => {
                    setSel(id)
                    if (id) setTab('element')
                  }}
                  onEditing={setEditing}
                  onBegin={() => remember()}
                  onLive={(id, p) => patchEl(id, p, false)}
                  onCommit={(id, p) => patchEl(id, p)}
                  onDropFiles={(files, point, target) => {
                    const frame = target ? slide.elements.find((e) => e.id === target) : null
                    void placePicture(files[0], { id: frame?.type === 'image' ? frame.id : null, at: point })
                    files.slice(1).forEach((f, k) => void placePicture(f, { id: null, at: { x: point.x + 4 * (k + 1), y: point.y + 4 * (k + 1) } }))
                  }}
                  onPickImage={(id) => pickPicture(id)}
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="mr-auto text-xs text-fg-3">
                  Slide {index + 1} of {deck.slides.length} · {LAYOUT_LABEL[slide.layout]}
                </span>
                <Button size="sm" variant="ghost" iconOnly icon={ArrowUp} aria-label="Move slide earlier" disabled={index === 0} onClick={() => moveSlide(index, index - 1)} />
                <Button size="sm" variant="ghost" iconOnly icon={ArrowDown} aria-label="Move slide later" disabled={index === deck.slides.length - 1} onClick={() => moveSlide(index, index + 1)} />
                <Button size="sm" variant="ghost" iconOnly icon={Copy} aria-label="Duplicate slide" onClick={() => insertSlide({ ...slide, id: uid('s'), elements: slide.elements.map((e) => ({ ...e, id: uid('e') })) })} />
                <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label="Delete slide" disabled={deck.slides.length < 2} onClick={removeSlide} />
              </div>

              <Notes slide={slide} onChange={(p) => onSlide((s) => ({ ...s, ...p }), `notes:${Object.keys(p).join()}`)} />
            </div>
          </section>

          <Inspector
            tab={tab}
            setTab={setTab}
            deck={deck}
            slide={slide}
            element={element}
            onPatchElement={(p) => element && patchEl(element.id, p)}
            onArrange={(a) => element && arrange(element.id, a)}
            onDuplicate={() => element && duplicateEl(element.id)}
            onDelete={() => element && removeEl(element.id)}
            onUpload={() => element && pickPicture(element.id)}
            onPatchSlide={(p) => onSlide((s) => ({ ...s, ...p }), 'slide-bg')}
            onAllBackgrounds={(c: Color | null) => commit((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, background: c })) }))}
            onTheme={(t) => setTheme(t, 'theme-edit')}
            onPreset={(id) => setTheme(themeFromPreset(id, deck.theme.footer), `preset:${id}`)}
          />
        </div>
      )}

      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void placePicture(f, imageTarget.current)
        }}
      />

      {!presenting && <DeckChat slideId={slide.id} flush={flush} onApply={applyEdit} onUndo={undoEdit} canUndo={(id) => !!snapshots[id]} />}
      {presenting && <Present deck={deck} start={index} onClose={closePresent} />}
      <PrintDeck deck={deck} />
    </div>
  )
}

/** What to say on this slide, and for how long, with a check that the words fit the time. */
function Notes({ slide, onChange }: { slide: DeckSlide; onChange: (p: Partial<DeckSlide>) => void }) {
  const words = wordCount(slide.notes)
  const needs = Math.round(words / WORDS_PER_SEC)
  const tight = needs > slide.seconds * 1.2
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_88px] gap-3">
      <Field label="What you say" hint={words ? `${words} words, about ${needs}s at speaking pace${tight ? `: more than this slide's ${slide.seconds}s` : ''}` : 'Speaker notes. Shown with N while presenting.'}>
        {(id) => <Textarea id={id} rows={3} invalid={tight} value={slide.notes} onChange={(e) => onChange({ notes: e.target.value })} />}
      </Field>
      <Field label="Seconds">
        {(id) => <Input id={id} type="number" min={0} max={600} step={5} value={slide.seconds} onChange={(e) => onChange({ seconds: Math.max(0, Math.min(600, Number(e.target.value) || 0)) })} />}
      </Field>
    </div>
  )
}

/** The deck as a run sheet: when each slide comes up, what is on screen, what is said. */
function Script({ deck, onPick, onLimit }: { deck: Deck; onPick: (index: number) => void; onLimit: (sec: number) => void }) {
  const starts = deck.slides.map((_, i) => deck.slides.slice(0, i).reduce((a, s) => a + s.seconds, 0))
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
      <div className="mx-auto mb-4 flex max-w-[1100px] items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-fg-3">
          Time limit (seconds)
          <Input inputSize="sm" type="number" min={30} max={1800} step={15} value={deck.limitSec} onChange={(e) => onLimit(Math.max(30, Math.min(1800, Math.round(Number(e.target.value) || 30))))} className="w-24" />
        </label>
      </div>
      <table className="mx-auto w-full max-w-[1100px] border-collapse text-left">
        <thead>
          <tr className="border-b border-line text-xs text-fg-3">
            <th className="w-14 py-2 font-medium">at</th>
            <th className="w-[30%] py-2 font-medium">on screen</th>
            <th className="py-2 font-medium">say</th>
            <th className="w-12 py-2 text-right font-medium">sec</th>
          </tr>
        </thead>
        <tbody>
          {deck.slides.map((s, i) => {
            const text = slideText(s)
            return (
              <tr key={s.id} className="cursor-pointer border-b border-line align-top transition-colors duration-[var(--dur-fast)] hover:bg-surface-2/60" onClick={() => onPick(i)}>
                <td className={cn('py-3 font-mono text-xs', starts[i] + s.seconds > deck.limitSec ? 'text-err' : 'text-fg-3')}>{mmss(starts[i])}</td>
                <td className="py-3 pr-4">
                  <button type="button" className="cursor-pointer text-left text-sm font-medium" onClick={() => onPick(i)}>
                    {text[0] ?? `Slide ${i + 1}`}
                  </button>
                  {text.length > 1 && <span className="mt-0.5 block text-xs text-fg-3">{text.slice(1).join(' · ')}</span>}
                </td>
                <td className="py-3 pr-4 text-sm">{s.notes || <span className="text-fg-3">No notes yet.</span>}</td>
                <td className="py-3 text-right text-sm text-fg-2">{s.seconds}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
