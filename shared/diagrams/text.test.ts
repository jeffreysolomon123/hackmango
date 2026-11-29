import { describe, expect, it } from 'vitest'
import { ELLIPSIS, balancedWrap, estimateMeasure as m, fitText, truncate, wrap } from './text.ts'

const font = { size: 14, weight: 400 }

describe('wrap', () => {
  it('keeps short text on one line', () => {
    expect(wrap('Run the checks', 500, font, m)).toEqual(['Run the checks'])
  })

  it('wraps at word boundaries and never exceeds the width', () => {
    const lines = wrap('Dependencies and app packed into one image', 120, font, m)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(m(l, font)).toBeLessThanOrEqual(120)
    expect(lines.join(' ')).toBe('Dependencies and app packed into one image')
  })

  it('breaks a single word that is wider than the line', () => {
    const lines = wrap('Supercalifragilisticexpialidocious', 80, font, m)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(m(l, font)).toBeLessThanOrEqual(80)
    expect(lines.join('')).toBe('Supercalifragilisticexpialidocious')
  })
})

describe('balancedWrap', () => {
  it('keeps the line count but splits evenly (no orphan word)', () => {
    const text = 'Layer cache skips unchanged steps'
    // Find a width where greedy wrapping leaves one word alone on the last line.
    let width = 0
    for (let w = 100; w < 400; w += 2) {
      const g = wrap(text, w, font, m)
      if (g.length === 2 && !g[1].includes(' ')) width = w
    }
    expect(width).toBeGreaterThan(0)
    const greedy = wrap(text, width, font, m)
    const balanced = balancedWrap(text, width, font, m)
    expect(balanced.length).toBe(greedy.length)
    expect(balanced[1].split(' ').length).toBeGreaterThan(1)
    for (const l of balanced) expect(m(l, font)).toBeLessThanOrEqual(width)
  })
})

describe('truncate', () => {
  it('returns text that fits unchanged', () => {
    expect(truncate('short', 200, font, m)).toBe('short')
  })
  it('cuts with an ellipsis inside the width', () => {
    const t = truncate('A very long label that does not fit', 90, font, m)
    expect(t.endsWith(ELLIPSIS)).toBe(true)
    expect(m(t, font)).toBeLessThanOrEqual(90)
  })
})

describe('fitText', () => {
  it('uses the preferred size when the text fits', () => {
    const f = fitText('Build the image', { maxWidth: 200, maxLines: 2, sizes: [16, 14], weight: 700 }, m)
    expect(f).toMatchObject({ size: 16, truncated: false, lines: ['Build the image'] })
  })

  it('shrinks before it truncates', () => {
    const text = 'Automatic triage service'
    const at16 = wrap(text, 150, { size: 16, weight: 700 }, m).length
    const f = fitText(text, { maxWidth: 150, maxLines: at16 - 1, sizes: [16, 15, 14, 12], weight: 700 }, m)
    expect(f.size).toBeLessThan(16)
    expect(f.truncated).toBe(false)
  })

  it('truncates only at the minimum size, and never overflows', () => {
    const text = 'An extremely long subtitle that cannot possibly fit in the space it was given here'
    const f = fitText(text, { maxWidth: 100, maxLines: 2, sizes: [13, 12], weight: 400 }, m)
    expect(f.truncated).toBe(true)
    expect(f.size).toBe(12)
    expect(f.lines).toHaveLength(2)
    for (const l of f.lines) expect(m(l, { size: 12, weight: 400 })).toBeLessThanOrEqual(100)
    expect(f.lines[1].endsWith(ELLIPSIS)).toBe(true)
  })
})
