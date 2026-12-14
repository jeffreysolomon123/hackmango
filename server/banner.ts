// The HackMango mascot and welcome screens for the terminal. The mango is pixel art
// traced from public/hackmango-mascot.svg, drawn two pixels per character cell with
// half blocks (▀ ▄), so each pixel is square. No dependencies: the postinstall
// welcome is bundled from this file too.

export type ColorMode = 'truecolor' | '256' | 'none'

/** How much color a terminal stream can show. */
export function colorMode(stream: { isTTY?: boolean }, env: NodeJS.ProcessEnv = process.env): ColorMode {
  if (!stream.isTTY || env.NO_COLOR || env.TERM === 'dumb') return 'none'
  const ct = (env.COLORTERM ?? '').toLowerCase()
  // Windows 10+ consoles and Windows Terminal both take 24-bit color.
  if (ct === 'truecolor' || ct === '24bit' || env.WT_SESSION || env.TERM_PROGRAM === 'vscode' || process.platform === 'win32')
    return 'truecolor'
  if (env.TERM_PROGRAM === 'Apple_Terminal') return '256'
  return /256|kitty|alacritty|wezterm|ghostty/.test(env.TERM ?? '') ? 'truecolor' : '256'
}

// ------------------------------------------------------------------ palette

type RGB = [number, number, number]
const PALETTE: Record<string, { rgb: RGB; x256: number }> = {
  o: { rgb: [254, 158, 21], x256: 214 }, // mango
  h: { rgb: [139, 90, 43], x256: 94 }, // headphones: lighter than the logo's #2B1700, so they show on dark terminals
  l: { rgb: [120, 186, 90], x256: 113 }, // leaf
}
const MANGO = PALETTE.o

const fg = (k: string, m: ColorMode) => {
  const p = PALETTE[k]
  return m === 'truecolor' ? `\x1b[38;2;${p.rgb.join(';')}m` : `\x1b[38;5;${p.x256}m`
}
const bg = (k: string, m: ColorMode) => {
  const p = PALETTE[k]
  return m === 'truecolor' ? `\x1b[48;2;${p.rgb.join(';')}m` : `\x1b[48;5;${p.x256}m`
}
const RESET = '\x1b[0m'

/** Paint helpers for one color mode; plain text when there is no color. */
export function painter(m: ColorMode) {
  const wrap = (open: string) => (s: string) => (m === 'none' ? s : `${open}${s}${RESET}`)
  const mango = m === 'truecolor' ? `\x1b[38;2;${MANGO.rgb.join(';')}m` : `\x1b[38;5;${MANGO.x256}m`
  return {
    mango: wrap(mango),
    mangoBold: wrap(`\x1b[1m${mango}`),
    leaf: wrap(m === 'none' ? '' : fg('l', m)),
    bold: wrap('\x1b[1m'),
    dim: wrap('\x1b[2m'),
    green: wrap('\x1b[32m'),
  }
}

// ------------------------------------------------------------------ the mango

// o mango, h headphones, l leaf, . empty
const MANGO_20 = `
.............llll...
...........llllll...
........hhllllll....
......hhhhlllll.....
.....hhh.hlhhhh.....
....hh..ohoooohh....
...hh.ooooooooohh...
...hhoooooooooooh...
..hhhoooooooooohhh..
.hhhhoooooooooohhhh.
.hhhhhoooooooohhhhh.
.hhhhhoooooooohhhhh.
.hhhhhoooooooohhhhh.
..hhhoooooooooohhh..
....oooooooooooo....
....ooooooooooo.....
....oooooooooo......
...oooooooooo.......
....oooooooo........
.....oooo...........`

const MANGO_16 = `
..........llll..
........lllll...
.....hhhlllll...
....hhhhlhhh....
...hh.ohooohh...
..hh.ooooooohh..
..hhoooooooohh..
.hhhoooooooohhh.
.hhhooooooohhhh.
.hhhooooooohhhh.
.hhhoooooooohhh.
...oooooooooo...
...ooooooooo....
...oooooooo.....
...ooooooo......
....oooo........`

/** The mascot as terminal lines, each `width` characters wide. Empty with no color. */
export function mascot(size: 'large' | 'small', m: ColorMode): string[] {
  if (m === 'none') return []
  const rows = (size === 'large' ? MANGO_20 : MANGO_16).trim().split('\n')
  const lines: string[] = []
  for (let y = 0; y < rows.length; y += 2) {
    const top = rows[y]
    const bottom = rows[y + 1] ?? '.'.repeat(top.length)
    let line = ''
    for (let x = 0; x < top.length; x++) {
      const t = top[x]
      const b = bottom[x]
      if (t === '.' && b === '.') line += ' '
      else if (b === '.') line += `${fg(t, m)}▀${RESET}`
      else if (t === '.') line += `${fg(b, m)}▄${RESET}`
      else if (t === b) line += `${fg(t, m)}█${RESET}`
      else line += `${fg(t, m)}${bg(b, m)}▀${RESET}`
    }
    lines.push(line)
  }
  return lines
}

// ------------------------------------------------------------------ layout

// oxlint-disable-next-line no-control-regex -- strips our own color codes to measure width
const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '').length

/** Art on the left and text beside it, or the text below the art on narrow terminals. */
function beside(art: string[], text: string[], columns: number): string {
  const artWidth = art.length ? visible(art[0]) : 0
  const textWidth = Math.max(...text.map(visible))
  const indent = '  '
  if (!art.length) return text.map((t) => indent + t).join('\n')
  if (indent.length + artWidth + 3 + textWidth > columns) return [...art, '', ...text].map((t) => indent + t).join('\n')
  // Centre the shorter column against the taller one.
  const height = Math.max(art.length, text.length)
  const artTop = Math.floor((height - art.length) / 2)
  const textTop = Math.floor((height - text.length) / 2)
  const out: string[] = []
  for (let i = 0; i < height; i++) {
    const a = art[i - artTop] ?? ' '.repeat(artWidth)
    const t = text[i - textTop] ?? ''
    out.push(`${indent}${a}   ${t}`.trimEnd())
  }
  return out.join('\n')
}

const REPO = 'github.com/jeffreysolomon123/hackmango'

/** The screen after `npm i -g hackmango`. */
export function welcome(version: string, m: ColorMode, columns = 80): string {
  const p = painter(m)
  const step = (n: string, name: string) => `${p.mango(n)} ${name}`
  const text = [
    `${p.mangoBold('HackMango')} ${p.dim(version)}`,
    p.dim('Your hackathon project, from idea to demo.'),
    '',
    `${p.green('✓')} ${p.bold('Installed.')} Start a project:`,
    `  ${p.mango('$')} cd my-hack     ${p.dim('your project folder')}`,
    `  ${p.mango('$')} hackmango      ${p.dim('opens it in your browser')}`,
    '',
    `${step('01', 'Details')}  ${step('02', 'Idea')}  ${step('03', 'Plan')}  ${step('04', 'Build')}  ${step('05', 'Deck')}`,
    '',
    p.dim('Works through the coding agent you use:'),
    p.dim('Claude Code, Codex or Antigravity. No API key.'),
    p.dim(`hackmango --help  ·  ${REPO}`),
  ]
  return `\n${beside(mascot('large', m), text, columns)}\n\n`
}

/** The header `hackmango` prints when it starts. */
export function header(version: string, m: ColorMode, columns = 80): string {
  const p = painter(m)
  const text = [`${p.mangoBold('HackMango')} ${p.dim(version)}`, p.dim('Your hackathon project, from idea to demo.')]
  return `\n${beside(mascot('small', m), text, columns)}\n`
}

