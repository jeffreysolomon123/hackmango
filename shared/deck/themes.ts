// Deck look: theme presets (a palette + a font pairing) and the fonts the editor offers.
// Element colours name a palette slot ("accent", "text"…) or a hex value, so switching
// the theme restyles every slide while custom colours stay as they are.

export const COLOR_TOKENS = ['bg', 'surface', 'text', 'muted', 'accent'] as const
export type ColorToken = (typeof COLOR_TOKENS)[number]
export type Palette = Record<ColorToken, string>

export const COLOR_TOKEN_LABEL: Record<ColorToken, string> = {
  bg: 'Background',
  surface: 'Surface',
  text: 'Text',
  muted: 'Muted text',
  accent: 'Accent',
}

/** Google Fonts the editor offers. `css` is the family as CSS uses it. */
export const FONTS = [
  { family: 'Inter', css: "'Inter', system-ui, sans-serif", kind: 'sans' },
  { family: 'Space Grotesk', css: "'Space Grotesk', system-ui, sans-serif", kind: 'sans' },
  { family: 'Poppins', css: "'Poppins', system-ui, sans-serif", kind: 'sans' },
  { family: 'Montserrat', css: "'Montserrat', system-ui, sans-serif", kind: 'sans' },
  { family: 'Outfit', css: "'Outfit', system-ui, sans-serif", kind: 'sans' },
  { family: 'Bricolage Grotesque', css: "'Bricolage Grotesque', system-ui, sans-serif", kind: 'sans' },
  { family: 'IBM Plex Sans', css: "'IBM Plex Sans', system-ui, sans-serif", kind: 'sans' },
  { family: 'DM Sans', css: "'DM Sans', system-ui, sans-serif", kind: 'sans' },
  { family: 'Sora', css: "'Sora', system-ui, sans-serif", kind: 'sans' },
  { family: 'Playfair Display', css: "'Playfair Display', Georgia, serif", kind: 'serif' },
  { family: 'DM Serif Display', css: "'DM Serif Display', Georgia, serif", kind: 'serif' },
  { family: 'Fraunces', css: "'Fraunces', Georgia, serif", kind: 'serif' },
  { family: 'Lora', css: "'Lora', Georgia, serif", kind: 'serif' },
  { family: 'JetBrains Mono', css: "'JetBrains Mono', ui-monospace, monospace", kind: 'mono' },
  { family: 'Space Mono', css: "'Space Mono', ui-monospace, monospace", kind: 'mono' },
] as const
export type FontFamily = (typeof FONTS)[number]['family']
export const FONT_FAMILIES = FONTS.map((f) => f.family) as [FontFamily, ...FontFamily[]]
export const fontCss = (family: string) => FONTS.find((f) => f.family === family)?.css ?? `'${family}', system-ui, sans-serif`

export type ThemePreset = { id: string; name: string; colors: Palette; headingFont: FontFamily; bodyFont: FontFamily }

export const THEMES = [
  { id: 'midnight', name: 'Midnight', colors: { bg: '#0c0c0a', surface: '#1b1b18', text: '#f2f1ea', muted: '#a3a296', accent: '#d4f25c' }, headingFont: 'Space Grotesk', bodyFont: 'Inter' },
  { id: 'paper', name: 'Paper', colors: { bg: '#f7f4ec', surface: '#ebe5d6', text: '#1d1b16', muted: '#6b665a', accent: '#d9480f' }, headingFont: 'Fraunces', bodyFont: 'DM Sans' },
  { id: 'ocean', name: 'Ocean', colors: { bg: '#0b1a2e', surface: '#13294a', text: '#eaf2ff', muted: '#93a9c9', accent: '#4cc9f0' }, headingFont: 'Sora', bodyFont: 'Inter' },
  { id: 'sunset', name: 'Sunset', colors: { bg: '#2a1033', surface: '#3d1a48', text: '#fff1ea', muted: '#d3a9b8', accent: '#ff8a5b' }, headingFont: 'Poppins', bodyFont: 'DM Sans' },
  { id: 'forest', name: 'Forest', colors: { bg: '#0f1f17', surface: '#1a3226', text: '#ecf5ee', muted: '#9bb5a3', accent: '#7ee081' }, headingFont: 'Bricolage Grotesque', bodyFont: 'IBM Plex Sans' },
  { id: 'clean', name: 'Clean', colors: { bg: '#ffffff', surface: '#f1f3f7', text: '#111827', muted: '#6b7280', accent: '#4f46e5' }, headingFont: 'Inter', bodyFont: 'Inter' },
  { id: 'editorial', name: 'Editorial', colors: { bg: '#fbfaf7', surface: '#efece4', text: '#151515', muted: '#5f5d57', accent: '#b8001f' }, headingFont: 'Playfair Display', bodyFont: 'Lora' },
  { id: 'terminal', name: 'Terminal', colors: { bg: '#050805', surface: '#0f1a10', text: '#d7f7d0', muted: '#7fa37a', accent: '#39ff88' }, headingFont: 'JetBrains Mono', bodyFont: 'Space Mono' },
  { id: 'bold', name: 'Bold', colors: { bg: '#ffd60a', surface: '#ffe566', text: '#0a0a0a', muted: '#3d3a2a', accent: '#0a0a0a' }, headingFont: 'Montserrat', bodyFont: 'Outfit' },
  { id: 'candy', name: 'Candy', colors: { bg: '#fff0f6', surface: '#ffd6e7', text: '#2b0a1d', muted: '#8a5470', accent: '#e64980' }, headingFont: 'Outfit', bodyFont: 'DM Sans' },
] as const satisfies readonly ThemePreset[]
export type ThemeId = (typeof THEMES)[number]['id']
export const THEME_IDS = THEMES.map((t) => t.id) as [ThemeId, ...ThemeId[]]
export const themeById = (id: string): ThemePreset => THEMES.find((t) => t.id === id) ?? THEMES[0]

/** Quick swatches offered next to the custom colour picker. */
export const SWATCHES = ['#ffffff', '#0a0a0a', '#f2f1ea', '#6b7280', '#ef4444', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899']
