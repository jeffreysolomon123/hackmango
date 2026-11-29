// Text fitting for diagrams (spec §4.3): measure, wrap to the width, shrink down to a
// minimum size, and only then truncate with an ellipsis. The caller supplies the
// measurer (canvas measureText in the browser, an estimate in tests).

export type FontSpec = {
  size: number
  weight: number
  mono?: boolean
  /** Letter spacing in em, e.g. -0.02. */
  tracking?: number
}

/** Advance width of `text` in px. */
export type Measure = (text: string, font: FontSpec) => number

export const ELLIPSIS = '…'

/**
 * Deterministic width estimate used by tests and by node-side layout. It slightly
 * over-estimates Satoshi, so a layout that fits here fits in the browser too.
 */
export const estimateMeasure: Measure = (text, font) => {
  let units = 0
  for (const ch of text) {
    if (font.mono) units += 0.6
    else if (ch === ' ') units += 0.26
    else if (/[iljtf.,:;'!|()[\]]/.test(ch)) units += 0.3
    else if (/[mwMW@]/.test(ch)) units += 0.86
    else if (/[A-Z0-9]/.test(ch)) units += 0.66
    else units += 0.54
  }
  const weightFactor = font.weight >= 700 ? 1.06 : font.weight >= 500 ? 1.02 : 1
  const tracking = (font.tracking ?? 0) * font.size * Math.max(0, [...text].length - 1)
  return units * font.size * weightFactor + tracking
}

/** Greedy word wrap. Words longer than the width are broken by characters. */
export function wrap(text: string, maxWidth: number, font: FontSpec, measure: Measure): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  const fits = (s: string) => measure(s, font) <= maxWidth

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (fits(candidate)) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    if (fits(word)) {
      line = word
      continue
    }
    // Break a single over-long word.
    let part = ''
    for (const ch of word) {
      if (fits(part + ch) || !part) part += ch
      else {
        lines.push(part)
        part = ch
      }
    }
    line = part
  }
  if (line) lines.push(line)
  return lines
}

/** Cut `text` so that text + ellipsis fits the width. */
export function truncate(text: string, maxWidth: number, font: FontSpec, measure: Measure): string {
  if (measure(text, font) <= maxWidth) return text
  const chars = [...text]
  let lo = 0
  let hi = chars.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(chars.slice(0, mid).join('').trimEnd() + ELLIPSIS, font) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return chars.slice(0, lo).join('').trimEnd() + ELLIPSIS
}

/**
 * Wrap into the fewest lines, then narrow the width as far as possible without adding
 * a line, so two-line text splits evenly instead of leaving one word on its own.
 */
export function balancedWrap(text: string, maxWidth: number, font: FontSpec, measure: Measure): string[] {
  const lines = wrap(text, maxWidth, font, measure)
  if (lines.length < 2) return lines
  let lo = 0
  let hi = maxWidth
  for (let i = 0; i < 14 && hi - lo > 1; i++) {
    const mid = (lo + hi) / 2
    if (wrap(text, mid, font, measure).length <= lines.length) hi = mid
    else lo = mid
  }
  return wrap(text, hi, font, measure)
}

export type FitOptions = {
  maxWidth: number
  maxLines: number
  /** Preferred size first, e.g. [16, 15, 14]. */
  sizes: number[]
  weight: number
  mono?: boolean
  tracking?: number
  /** Split multi-line text evenly (default true). */
  balance?: boolean
}

export type FittedText = {
  lines: string[]
  size: number
  /** Widest line in px. */
  width: number
  truncated: boolean
}

/** Wrap, then shrink, then truncate. Text never exceeds maxWidth x maxLines. */
export function fitText(text: string, opts: FitOptions, measure: Measure): FittedText {
  const fontAt = (size: number): FontSpec => ({ size, weight: opts.weight, mono: opts.mono, tracking: opts.tracking })
  const widest = (lines: string[], font: FontSpec) => Math.max(0, ...lines.map((l) => measure(l, font)))

  for (const size of opts.sizes) {
    const font = fontAt(size)
    const lines = wrap(text, opts.maxWidth, font, measure)
    if (lines.length <= opts.maxLines) {
      const out = opts.balance === false ? lines : balancedWrap(text, opts.maxWidth, font, measure)
      return { lines: out, size, width: widest(out, font), truncated: false }
    }
  }
  const size = opts.sizes[opts.sizes.length - 1]
  const font = fontAt(size)
  const all = wrap(text, opts.maxWidth, font, measure)
  const kept = all.slice(0, opts.maxLines)
  const rest = all.slice(opts.maxLines - 1).join(' ')
  kept[kept.length - 1] = truncate(rest, opts.maxWidth, font, measure)
  return { lines: kept, size, width: widest(kept, font), truncated: true }
}

/** Would `text` fit in maxLines at the first size without shrinking? */
export function fitsAt(text: string, maxWidth: number, maxLines: number, font: FontSpec, measure: Measure) {
  return wrap(text, maxWidth, font, measure).length <= maxLines
}
