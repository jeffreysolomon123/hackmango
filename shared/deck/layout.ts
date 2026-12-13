// Lays a content slide (layout + title, points…) out as free-form elements.
// Positions are in % of the slide; font sizes in cqw (1% of the slide's width), so a
// line of text of size s with line height l is s * l * 16/9 % of the slide's height.

import type { DeckSlide, ImageElement, ShapeElement, SlideContent, SlideElement, TextElement } from './schemas.ts'

const X = 6.5 // side margin
const W = 100 - 2 * X

type Ctx = { deckTitle: string }
type TextInit = Partial<Omit<TextElement, 'type' | 'id'>> & Pick<TextElement, 'x' | 'y' | 'w' | 'h' | 'text' | 'size'>

export function textEl(id: string, t: TextInit): TextElement {
  return {
    type: 'text',
    id,
    opacity: 1,
    font: 'body',
    weight: 400,
    italic: false,
    underline: false,
    uppercase: false,
    align: 'left',
    valign: 'top',
    color: 'text',
    background: 'transparent',
    list: 'none',
    lineHeight: 1.25,
    letterSpacing: 0,
    ...t,
  }
}

export function shapeEl(id: string, s: Partial<Omit<ShapeElement, 'type' | 'id'>> & Pick<ShapeElement, 'x' | 'y' | 'w' | 'h' | 'shape'>): ShapeElement {
  return { type: 'shape', id, opacity: 1, fill: 'accent', stroke: 'transparent', strokeWidth: 0, radius: 0, ...s }
}

export function imageEl(id: string, i: Partial<Omit<ImageElement, 'type' | 'id'>> & Pick<ImageElement, 'x' | 'y' | 'w' | 'h'>): ImageElement {
  return { type: 'image', id, opacity: 1, src: '', alt: '', fit: 'cover', radius: 0, ...i }
}

/** "Label: detail" -> its two halves. */
export function splitStep(s: string) {
  const i = s.indexOf(':')
  return i > 0 && i < 40 ? { label: s.slice(0, i).trim(), detail: s.slice(i + 1).trim() } : { label: s.trim(), detail: '' }
}

/** "today | ours" -> its two halves. */
function splitCompare(s: string) {
  const i = s.indexOf('|')
  return i >= 0 ? { left: s.slice(0, i).trim(), right: s.slice(i + 1).trim() } : { left: '', right: s.trim() }
}

export function compileSlide(c: SlideContent, id: string, ctx: Ctx): DeckSlide {
  const els: SlideElement[] = []
  let n = 0
  const nid = () => `${id}-e${++n}`
  const add = <T extends SlideElement>(e: T) => (els.push(e), e)
  const points = c.points.map((p) => p.trim()).filter(Boolean)
  const kicker = (y: number, x = X, w = W) =>
    c.kicker && add(textEl(nid(), { x, y, w, h: 4.5, text: c.kicker, size: 1.4, weight: 600, uppercase: true, letterSpacing: 0.12, color: 'accent', font: 'heading' }))

  switch (c.layout) {
    case 'title':
      add(shapeEl(nid(), { x: 68, y: -25, w: 48, h: 85, shape: 'ellipse', fill: 'accent', opacity: 0.12 }))
      add(shapeEl(nid(), { x: X, y: 30, w: 6, h: 1.2, shape: 'rect', fill: 'accent', radius: 0.3 }))
      kicker(23)
      add(textEl(nid(), { x: X, y: 35, w: W, h: 28, text: c.title, size: 7.2, weight: 800, font: 'heading', lineHeight: 1.02, letterSpacing: -0.02 }))
      if (c.body) add(textEl(nid(), { x: X, y: 65, w: 72, h: 14, text: c.body, size: 2.4, color: 'muted', lineHeight: 1.3 }))
      break

    case 'statement':
      add(shapeEl(nid(), { x: 3.5, y: 29, w: 0.5, h: 30, shape: 'rect', fill: 'accent' }))
      kicker(22)
      add(textEl(nid(), { x: X, y: 28, w: 85, h: 36, text: c.title, size: 4.4, weight: 700, font: 'heading', lineHeight: 1.12, letterSpacing: -0.01 }))
      if (c.body) add(textEl(nid(), { x: X, y: 67, w: 75, h: 14, text: c.body, size: 2, color: 'muted', lineHeight: 1.35 }))
      break

    case 'stat':
      kicker(15)
      add(textEl(nid(), { x: X, y: 20, w: W, h: 24, text: c.stat?.value ?? '–', size: 12, weight: 800, font: 'heading', color: 'accent', lineHeight: 1, letterSpacing: -0.03 }))
      if (c.stat?.label) add(textEl(nid(), { x: X, y: 45, w: W, h: 7, text: c.stat.label, size: 2.4, weight: 600 }))
      add(textEl(nid(), { x: X, y: 55, w: 72, h: 15, text: c.title, size: 2.1, color: 'muted', lineHeight: 1.3 }))
      if (c.body) add(textEl(nid(), { x: X, y: 74, w: 72, h: 6, text: c.body, size: 1.3, color: 'muted', italic: true }))
      break

    case 'bullets': {
      kicker(13)
      add(textEl(nid(), { x: X, y: 18, w: W, h: 13, text: c.title, size: 3.6, weight: 700, font: 'heading', lineHeight: 1.12 }))
      let y = 34
      if (c.body) {
        add(textEl(nid(), { x: X, y: 32, w: 80, h: 8, text: c.body, size: 1.8, color: 'muted' }))
        y = 43
      }
      add(textEl(nid(), { x: X, y, w: 82, h: 86 - y, text: points.join('\n'), size: 2.2, list: 'bullet', lineHeight: 1.55 }))
      break
    }

    case 'steps': {
      kicker(13)
      add(textEl(nid(), { x: X, y: 18, w: W, h: 13, text: c.title, size: 3.4, weight: 700, font: 'heading', lineHeight: 1.12 }))
      const steps = points.slice(0, 4)
      const count = Math.max(1, steps.length)
      const gap = 2.4
      const cw = (W - gap * (count - 1)) / count
      steps.forEach((p, i) => {
        const x = X + i * (cw + gap)
        const s = splitStep(p)
        add(shapeEl(nid(), { x, y: 38, w: cw, h: 44, shape: 'rect', fill: 'surface', radius: 1.2 }))
        add(textEl(nid(), { x: x + 2, y: 42, w: cw - 4, h: 5, text: String(i + 1).padStart(2, '0'), size: 1.4, font: 'heading', weight: 700, color: 'accent' }))
        add(textEl(nid(), { x: x + 2, y: 49, w: cw - 4, h: 10, text: s.label, size: 2, weight: 700, font: 'heading', lineHeight: 1.15 }))
        if (s.detail) add(textEl(nid(), { x: x + 2, y: 61, w: cw - 4, h: 19, text: s.detail, size: 1.5, color: 'muted', lineHeight: 1.35 }))
      })
      break
    }

    case 'demo':
      add(shapeEl(nid(), { x: X, y: 25.6, w: 1, h: 1.78, shape: 'ellipse', fill: 'accent' }))
      add(textEl(nid(), { x: X + 1.8, y: 24.5, w: 36, h: 4.5, text: c.kicker ?? 'Live demo', size: 1.4, weight: 600, uppercase: true, letterSpacing: 0.12, color: 'accent', font: 'heading' }))
      add(textEl(nid(), { x: X, y: 31, w: 38, h: 30, text: c.title, size: 3.2, weight: 700, font: 'heading', lineHeight: 1.15 }))
      if (c.body) add(textEl(nid(), { x: X, y: 63, w: 38, h: 14, text: c.body, size: 1.7, color: 'muted', lineHeight: 1.35 }))
      add(shapeEl(nid(), { x: 50, y: 17, w: 43.5, h: 66, shape: 'rect', fill: 'surface', radius: 1.5 }))
      add(textEl(nid(), { x: 53.5, y: 23, w: 37, h: 54, text: points.join('\n'), size: 2, list: 'number', lineHeight: 1.75, valign: 'middle' }))
      break

    case 'media':
      kicker(18, X, 38)
      add(textEl(nid(), { x: X, y: 23, w: 38, h: 24, text: c.title, size: 3.2, weight: 700, font: 'heading', lineHeight: 1.15 }))
      if (c.body) add(textEl(nid(), { x: X, y: 49, w: 38, h: 14, text: c.body, size: 1.7, color: 'muted', lineHeight: 1.35 }))
      if (points.length) add(textEl(nid(), { x: X, y: c.body ? 64 : 50, w: 38, h: 20, text: points.join('\n'), size: 1.6, list: 'bullet', lineHeight: 1.5 }))
      add(imageEl(nid(), { x: 49, y: 14, w: 44.5, h: 70, radius: 1.2, alt: 'Screenshot' }))
      break

    case 'compare': {
      kicker(13)
      add(textEl(nid(), { x: X, y: 18, w: W, h: 13, text: c.title, size: 3.4, weight: 700, font: 'heading', lineHeight: 1.12 }))
      const rows = points.map(splitCompare)
      const colW = (W - 3) / 2
      add(shapeEl(nid(), { x: X, y: 36, w: colW, h: 48, shape: 'rect', fill: 'surface', radius: 1.2 }))
      add(textEl(nid(), { x: X + 2.5, y: 40, w: colW - 5, h: 5, text: 'Today', size: 1.4, weight: 600, uppercase: true, letterSpacing: 0.1, color: 'muted', font: 'heading' }))
      add(textEl(nid(), { x: X + 2.5, y: 47, w: colW - 5, h: 34, text: rows.map((r) => r.left || '–').join('\n'), size: 1.8, list: 'bullet', color: 'muted', lineHeight: 1.55 }))
      const rx = X + colW + 3
      add(shapeEl(nid(), { x: rx, y: 36, w: colW, h: 48, shape: 'rect', fill: 'accent', opacity: 0.14, radius: 1.2 }))
      add(textEl(nid(), { x: rx + 2.5, y: 40, w: colW - 5, h: 5, text: ctx.deckTitle || 'Ours', size: 1.4, weight: 700, uppercase: true, letterSpacing: 0.1, color: 'accent', font: 'heading' }))
      add(textEl(nid(), { x: rx + 2.5, y: 47, w: colW - 5, h: 34, text: rows.map((r) => r.right).join('\n'), size: 1.8, list: 'bullet', lineHeight: 1.55 }))
      break
    }

    case 'close':
      add(shapeEl(nid(), { x: -18, y: 55, w: 45, h: 80, shape: 'ellipse', fill: 'accent', opacity: 0.1 }))
      kicker(23)
      add(textEl(nid(), { x: X, y: 29, w: 85, h: 28, text: c.title, size: 5, weight: 800, font: 'heading', lineHeight: 1.08, letterSpacing: -0.01 }))
      if (c.body) add(textEl(nid(), { x: X, y: 58, w: 75, h: 10, text: c.body, size: 2, color: 'muted', lineHeight: 1.35 }))
      if (points.length) add(textEl(nid(), { x: X, y: 71, w: W, h: 8, text: points.join('   ·   '), size: 1.7, weight: 500, color: 'accent' }))
      break
  }

  return { id, layout: c.layout, background: null, notes: c.notes, seconds: c.seconds, elements: els }
}

/** Starter slides for "Add slide": a blank page or a layout with placeholder text. */
export const SLIDE_TEMPLATES: { id: SlideContent['layout'] | 'blank'; label: string; content: SlideContent | null }[] = [
  { id: 'blank', label: 'Blank', content: null },
  { id: 'title', label: 'Title', content: { layout: 'title', kicker: null, title: 'Product name', body: 'One line that says what it does', stat: null, points: [], notes: '', seconds: 15 } },
  { id: 'statement', label: 'Statement', content: { layout: 'statement', kicker: 'The problem', title: 'One sentence the judges remember', body: 'A supporting line', stat: null, points: [], notes: '', seconds: 20 } },
  { id: 'stat', label: 'Big number', content: { layout: 'stat', kicker: 'Why it matters', title: 'What this number means for the people who have the problem', body: 'Source: where the number comes from', stat: { value: '40 min', label: 'lost every day' }, points: [], notes: '', seconds: 20 } },
  { id: 'bullets', label: 'Bullets', content: { layout: 'bullets', kicker: null, title: 'A short title', body: null, stat: null, points: ['First point', 'Second point', 'Third point'], notes: '', seconds: 20 } },
  { id: 'steps', label: 'How it works', content: { layout: 'steps', kicker: 'How it works', title: 'Three parts, one loop', body: null, stat: null, points: ['Capture: what comes in', 'Decide: what happens', 'Deliver: what comes out'], notes: '', seconds: 20 } },
  { id: 'media', label: 'Screenshot', content: { layout: 'media', kicker: 'The solution', title: 'What we built', body: 'Two sentences about it.', stat: null, points: [], notes: '', seconds: 20 } },
  { id: 'demo', label: 'Live demo', content: { layout: 'demo', kicker: 'Live demo', title: 'Watch it work', body: null, stat: null, points: ['Open the app', 'Do the main thing', 'See the result'], notes: '', seconds: 45 } },
  { id: 'compare', label: 'Compare', content: { layout: 'compare', kicker: 'Why it is different', title: 'What people use today falls short', body: null, stat: null, points: ['Spreadsheets | One message', 'Hours of back and forth | An answer in seconds'], notes: '', seconds: 20 } },
  { id: 'close', label: 'Close', content: { layout: 'close', kicker: 'Next steps', title: 'The ask, in one line', body: null, stat: null, points: ['demo link', 'team'], notes: '', seconds: 15 } },
]
