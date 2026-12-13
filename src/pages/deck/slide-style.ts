// Styles shared by the slide renderer, the editor and its controls.

import type { CSSProperties } from 'react'
import type { Color, DeckSlide, DeckTheme, SlideElement, TextElement } from '../../../shared/deck/schemas'
import { COLOR_TOKENS, fontCss } from '../../../shared/deck/themes'

/** A palette slot or hex as the colour it shows in this theme (for swatches). */
export const resolveColor = (c: Color, theme: DeckTheme) => (c === 'transparent' ? 'transparent' : c.startsWith('#') ? c : theme.colors[c as keyof DeckTheme['colors']])

/** A colour as CSS: palette slots become the frame's variables. */
export const cssColor = (c: Color) => (c === 'transparent' ? 'transparent' : c.startsWith('#') ? c : `var(--d-${c})`)

export function themeVars(t: DeckTheme): CSSProperties {
  const vars: Record<string, string> = { '--d-heading': fontCss(t.headingFont), '--d-body': fontCss(t.bodyFont) }
  for (const k of COLOR_TOKENS) vars[`--d-${k}`] = t.colors[k]
  return vars as CSSProperties
}

export const textFont = (e: TextElement) => (e.font === 'heading' ? 'var(--d-heading)' : e.font === 'body' ? 'var(--d-body)' : fontCss(e.font))

/** The text box's type styles, shared with the in-place editor so editing looks like the slide. */
export function textStyle(e: TextElement): CSSProperties {
  return {
    fontFamily: textFont(e),
    fontSize: `${e.size}cqw`,
    fontWeight: e.weight,
    fontStyle: e.italic ? 'italic' : 'normal',
    textDecoration: e.underline ? 'underline' : 'none',
    textTransform: e.uppercase ? 'uppercase' : 'none',
    textAlign: e.align,
    color: cssColor(e.color),
    lineHeight: e.lineHeight,
    letterSpacing: `${e.letterSpacing}em`,
  }
}

export const boxStyle = (e: SlideElement): CSSProperties => ({
  position: 'absolute',
  left: `${e.x}%`,
  top: `${e.y}%`,
  width: `${e.w}%`,
  height: `${e.h}%`,
  opacity: e.opacity,
})

/** The words on a slide, for the script view and accessible names. */
export const slideText = (s: DeckSlide) => s.elements.flatMap((e) => (e.type === 'text' && e.text.trim() ? [e.text.replace(/\n+/g, ' · ')] : []))
