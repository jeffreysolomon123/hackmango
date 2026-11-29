// Diagram themes (spec §4.3): two token sets derived from the app's design tokens
// (src/index.css). Independent of the app theme; "light" is the default because
// exports usually land on white documents. Solid colours only, so exports render
// the same everywhere. Text pairs meet WCAG AA (checked in theme.test.ts).

import type { DiagramTheme } from './schema.ts'
import type { Paint } from './scene.ts'

export type ThemeTokens = Record<Exclude<Paint, 'none'>, string>

export const THEMES: Record<DiagramTheme, ThemeTokens> = {
  light: {
    bg: '#fafaf7',
    surface: '#ffffff',
    surface2: '#f4f4f0',
    line: '#e3e3dd',
    lineStrong: '#cdcdc6',
    fg: '#161613',
    fg2: '#54544d',
    fg3: '#6b6b64',
    connector: '#8c8c84',
    // The accent is the app's "best time" highlight; on paper it is the inverted card.
    accent: '#161613',
    accentFg: '#fafaf7',
    accentFg2: '#b8b8af',
    groupFill: '#f3f3ef',
    groupLine: '#dcdcd5',
  },
  dark: {
    bg: '#121210',
    surface: '#191916',
    surface2: '#21211d',
    line: '#2b2b27',
    lineStrong: '#3b3b36',
    fg: '#ecece4',
    fg2: '#a3a399',
    fg3: '#8f8f86',
    connector: '#6e6e67',
    accent: '#e3e3e3',
    accentFg: '#121210',
    accentFg2: '#4a4a45',
    groupFill: '#161614',
    groupLine: '#2e2e2a',
  },
}

export const FONT_FAMILY = "Satoshi, 'Helvetica Neue', Arial, sans-serif"
export const MONO_FAMILY = "'Cascadia Mono', 'SF Mono', 'JetBrains Mono', Consolas, monospace"

/** WCAG relative luminance contrast between two #rrggbb colours. */
export function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
