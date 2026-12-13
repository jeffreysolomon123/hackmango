// Deck chat: what the agent may change, and how a change is applied to the deck in
// the editor. Slides the agent keeps or only rewords keep the team's design (their
// positions, images, colours); slides it rebuilds are laid out fresh from a layout,
// carrying over any pictures the team placed.

import { z } from 'zod'
import { compileSlide } from './layout.ts'
import { Deck, SlideContent, themeFromPreset, type DeckSlide } from './schemas.ts'
import { THEME_IDS } from './themes.ts'

export const SlideOp = z.discriminatedUnion('op', [
  /** Unchanged. */
  z.object({ op: z.literal('keep'), id: z.string() }),
  /** Same design, new words: replace the text of some elements, and/or the notes and timing. */
  z.object({
    op: z.literal('reword'),
    id: z.string(),
    texts: z.array(z.object({ elementId: z.string(), text: z.string() })).default([]),
    notes: z.string().nullable().default(null),
    seconds: z.number().min(0).max(600).nullable().default(null),
  }),
  /** Laid out fresh from content. `id` null: a new slide. */
  SlideContent.extend({ op: z.literal('rebuild'), id: z.string().nullable().default(null) }),
])
export type SlideOp = z.infer<typeof SlideOp>

export const DeckEditDraft = z.object({
  summary: z.string().min(1),
  changes: z.array(z.string().min(1)).min(1).max(14),
  title: z.string().min(1).nullable().default(null),
  limitSec: z.number().int().min(30).max(1800).nullable().default(null),
  theme: z.enum(THEME_IDS).nullable().catch(null).default(null),
  /** The whole deck in its new order, or null when the slides do not change. A slide left out is deleted. */
  slides: z.array(SlideOp).min(1).max(30).nullable().default(null),
})
export type DeckEditDraft = z.infer<typeof DeckEditDraft>

const newSlideId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Rebuilds a slide, keeping the pictures the team placed on it. */
function rebuild(op: Extract<SlideOp, { op: 'rebuild' }>, old: DeckSlide | undefined, deckTitle: string): DeckSlide {
  const id = old?.id ?? newSlideId()
  const slide = compileSlide(op, id, { deckTitle })
  const pictures = (old?.elements ?? []).filter((e) => e.type === 'image' && e.src)
  for (const pic of pictures) {
    const slot = slide.elements.find((e) => e.type === 'image' && !e.src)
    if (slot && slot.type === 'image' && pic.type === 'image') Object.assign(slot, { src: pic.src, alt: pic.alt || slot.alt })
    else slide.elements.push({ ...pic, id: `${id}-p${slide.elements.length + 1}` })
  }
  return slide
}

/** Applies an edit to the deck as it is now. Ops naming slides that no longer exist are skipped. */
export function applyDeckEdit(deck: Deck, edit: DeckEditDraft): Deck {
  const byId = new Map(deck.slides.map((s) => [s.id, s]))
  const title = edit.title ?? deck.title
  let slides = deck.slides
  if (edit.slides) {
    const next: DeckSlide[] = []
    const used = new Set<string>()
    for (const op of edit.slides) {
      const old = op.id ? byId.get(op.id) : undefined
      if (op.op !== 'rebuild' && !old) continue
      if (old && used.has(old.id)) continue
      if (op.op === 'keep') next.push(old!)
      else if (op.op === 'reword') {
        const texts = new Map(op.texts.map((t) => [t.elementId, t.text]))
        next.push({
          ...old!,
          notes: op.notes ?? old!.notes,
          seconds: op.seconds ?? old!.seconds,
          elements: old!.elements.map((e) => (e.type === 'text' && texts.has(e.id) ? { ...e, text: texts.get(e.id)! } : e)),
        })
      } else next.push(rebuild(op, old, title))
      if (old) used.add(old.id)
    }
    if (next.length) slides = next
  }
  return {
    ...deck,
    title,
    limitSec: edit.limitSec ?? deck.limitSec,
    theme: edit.theme ? themeFromPreset(edit.theme, deck.theme.footer) : deck.theme,
    slides,
  }
}

/** The deck as the agent reads it: words and structure, not positions. */
export function deckForPrompt(deck: Deck) {
  return {
    title: deck.title,
    tagline: deck.tagline,
    limitSec: deck.limitSec,
    theme: deck.theme.preset,
    slides: deck.slides.map((s) => ({
      id: s.id,
      layout: s.layout,
      seconds: s.seconds,
      notes: s.notes,
      texts: s.elements.filter((e) => e.type === 'text' && e.text.trim()).map((e) => ({ elementId: e.id, text: e.type === 'text' ? e.text : '' })),
      pictures: s.elements.filter((e) => e.type === 'image').map((e) => (e.type === 'image' && e.src ? 'placed' : 'empty placeholder')),
    })),
  }
}
