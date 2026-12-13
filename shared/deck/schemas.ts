// Deck: the pitch deck and demo script, drafted by the agent from the blueprint and
// then designed and edited by the team.
//
// The agent writes slides as content (a layout + title, points…). The server lays
// each one out as free-form elements (text boxes, images, shapes, positioned in % of
// the slide), and from then on the elements are the slide: the editor drags, resizes
// and restyles them. Colours name a theme palette slot or a hex value.

import { z } from 'zod'
import { compileSlide } from './layout.ts'
import { COLOR_TOKENS, FONT_FAMILIES, THEME_IDS, themeById } from './themes.ts'

/* ------------------------------------------------------------------ content (what the agent writes) */

export const SLIDE_LAYOUTS = ['title', 'statement', 'stat', 'bullets', 'steps', 'demo', 'media', 'compare', 'close'] as const
export const SlideLayout = z.enum(SLIDE_LAYOUTS)
export type SlideLayout = z.infer<typeof SlideLayout>

export const SlideContent = z.object({
  /**
   * title: name + pitch · statement: one big sentence · stat: one number · bullets: up to 4 points
   * steps: how it works, left to right · demo: the live demo beats · media: text + a screenshot
   * compare: today vs. ours, row by row · close: the ask
   */
  layout: SlideLayout,
  /** Small label above the title. */
  kicker: z.string().nullable().default(null),
  title: z.string().min(1),
  body: z.string().nullable().default(null),
  /** stat layout only: the number and what it counts. */
  stat: z.object({ value: z.string().min(1), label: z.string() }).nullable().default(null),
  /** Bullets, steps ("Label: detail"), demo beats, compare rows ("today | ours") or closing links. */
  points: z.array(z.string()).max(6).default([]),
  /** What to say while this slide is up. */
  notes: z.string().default(''),
  seconds: z.number().min(0).max(600).default(20),
})
export type SlideContent = z.infer<typeof SlideContent>

/* ------------------------------------------------------------------ design (what the editor edits) */

export const Color = z.string().regex(new RegExp(`^(${COLOR_TOKENS.join('|')}|transparent|#[0-9a-fA-F]{6})$`), 'a palette slot or #rrggbb')
export type Color = z.infer<typeof Color>

/** Position and size in % of the slide (x, w of its width; y, h of its height). */
const box = {
  id: z.string().min(1).max(40),
  x: z.number().min(-100).max(200),
  y: z.number().min(-100).max(200),
  w: z.number().min(0.5).max(300),
  h: z.number().min(0.5).max(300),
  opacity: z.number().min(0).max(1).default(1),
}

export const TextElement = z.object({
  type: z.literal('text'),
  ...box,
  text: z.string().max(4000),
  /** The theme's heading or body font, or a specific family. */
  font: z.union([z.enum(['heading', 'body']), z.enum(FONT_FAMILIES)]).default('body'),
  /** In cqw: 1 = 1% of the slide's width. */
  size: z.number().min(0.4).max(40),
  weight: z.number().int().min(100).max(900).default(400),
  italic: z.boolean().default(false),
  underline: z.boolean().default(false),
  uppercase: z.boolean().default(false),
  align: z.enum(['left', 'center', 'right']).default('left'),
  valign: z.enum(['top', 'middle', 'bottom']).default('top'),
  color: Color.default('text'),
  background: Color.default('transparent'),
  list: z.enum(['none', 'bullet', 'number']).default('none'),
  lineHeight: z.number().min(0.7).max(3).default(1.25),
  /** In em. */
  letterSpacing: z.number().min(-0.2).max(1).default(0),
})
export type TextElement = z.infer<typeof TextElement>

export const ImageElement = z.object({
  type: z.literal('image'),
  ...box,
  /** An uploaded asset (/api/deck/assets/…) or an https URL. Empty: a placeholder to drop a picture into. */
  src: z.string().max(2000).default(''),
  alt: z.string().max(300).default(''),
  fit: z.enum(['cover', 'contain']).default('cover'),
  /** Corner radius in cqw. */
  radius: z.number().min(0).max(50).default(0),
})
export type ImageElement = z.infer<typeof ImageElement>

export const ShapeElement = z.object({
  type: z.literal('shape'),
  ...box,
  shape: z.enum(['rect', 'ellipse', 'line']),
  fill: Color.default('accent'),
  stroke: Color.default('transparent'),
  /** In cqw. */
  strokeWidth: z.number().min(0).max(10).default(0),
  radius: z.number().min(0).max(50).default(0),
})
export type ShapeElement = z.infer<typeof ShapeElement>

export const SlideElement = z.discriminatedUnion('type', [TextElement, ImageElement, ShapeElement])
export type SlideElement = z.infer<typeof SlideElement>

const SlideShape = z.object({
  id: z.string().min(1).max(40),
  /** The layout it was built from (a label in the editor), or blank. */
  layout: z.enum([...SLIDE_LAYOUTS, 'blank']).default('blank'),
  /** Overrides the theme background for this slide. */
  background: Color.nullable().default(null),
  notes: z.string().default(''),
  seconds: z.number().min(0).max(600).default(20),
  /** Back to front. */
  elements: z.array(SlideElement).max(80),
})

/** Decks saved before the editor stored content fields instead of elements: lay those out on read. */
function upgradeSlide(v: unknown, deckTitle: string): unknown {
  if (!v || typeof v !== 'object' || Array.isArray((v as { elements?: unknown }).elements)) return v
  const legacy = SlideContent.extend({ id: z.string() }).safeParse(v)
  return legacy.success ? compileSlide(legacy.data, legacy.data.id, { deckTitle }) : v
}

export const DeckSlide = SlideShape
export type DeckSlide = z.infer<typeof DeckSlide>

export const DeckTheme = z.object({
  /** The preset it started from; colours and fonts may since have been changed. */
  preset: z.string().default('midnight'),
  colors: z.object(Object.fromEntries(COLOR_TOKENS.map((t) => [t, z.string().regex(/^#[0-9a-fA-F]{6}$/)])) as Record<(typeof COLOR_TOKENS)[number], z.ZodString>),
  headingFont: z.enum(FONT_FAMILIES),
  bodyFont: z.enum(FONT_FAMILIES),
  /** Deck title and page number along the bottom of each slide. */
  footer: z.boolean().default(true),
})
export type DeckTheme = z.infer<typeof DeckTheme>

export const themeFromPreset = (id: string, footer = true): DeckTheme => {
  const t = themeById(id)
  return { preset: t.id, colors: { ...t.colors }, headingFont: t.headingFont, bodyFont: t.bodyFont, footer }
}

/** What the agent returns: content slides, and the theme preset that suits the product. */
export const DeckDraft = z.object({
  title: z.string().min(1),
  tagline: z.string().default(''),
  /** Time limit for the pitch, in seconds. */
  limitSec: z.number().int().min(30).max(1800).default(180),
  theme: z.enum(THEME_IDS).catch('midnight').default('midnight'),
  slides: z.array(SlideContent).min(4).max(14),
})
export type DeckDraft = z.infer<typeof DeckDraft>

/** .hackmango/deck/<problem>/deck.json */
export const Deck = z.preprocess(
  (v) => {
    if (!v || typeof v !== 'object') return v
    const d = v as { title?: unknown; slides?: unknown; theme?: unknown }
    const title = typeof d.title === 'string' ? d.title : ''
    return {
      ...d,
      theme: d.theme && typeof d.theme === 'object' ? d.theme : themeFromPreset('midnight'),
      slides: Array.isArray(d.slides) ? d.slides.map((s) => upgradeSlide(s, title)) : d.slides,
    }
  },
  z.object({
    title: z.string().min(1),
    tagline: z.string().default(''),
    limitSec: z.number().int().min(30).max(1800).default(180),
    theme: DeckTheme,
    slides: z.array(DeckSlide).min(1).max(40),
  }),
)
export type Deck = z.infer<typeof Deck>

/** Lays a fresh draft out as an editable deck. */
export function deckFromDraft(d: DeckDraft): Deck {
  return {
    title: d.title,
    tagline: d.tagline,
    limitSec: d.limitSec,
    theme: themeFromPreset(d.theme),
    slides: d.slides.map((s, i) => compileSlide(s, `s${i + 1}`, { deckTitle: d.title })),
  }
}

/* ------------------------------------------------------------------ state on disk */

export const DeckStatus = z.enum(['running', 'done', 'failed', 'cancelled', 'interrupted'])
export type DeckStatus = z.infer<typeof DeckStatus>

/** .hackmango/deck/<problem>/state.json: the state of the latest draft (not of the saved deck). */
export const DeckState = z.object({
  /** Which finished blueprint the latest draft was made from. */
  planKey: z.string(),
  status: DeckStatus,
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  agentCalls: z.number().int().min(0),
  message: z.string().nullable(),
})
export type DeckState = z.infer<typeof DeckState>

/** GET /api/deck */
export type DeckResponse = {
  /** A finished blueprint exists, so a deck can be drafted. */
  ready: boolean
  state: DeckState | null
  /** The saved deck. A failed or cancelled redraft leaves it untouched. */
  deck: Deck | null
  /** The blueprint changed after this deck was made. */
  stale: boolean
}

/** Uploaded pictures: content-addressed files in .hackmango/deck/assets/. */
export const ASSET_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' } as const
export const isAssetName = (s: string) => /^[0-9a-f]{24}\.(png|jpg|gif|webp)$/.test(s)
