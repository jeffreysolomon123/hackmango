import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { embedFont, fontFaceCss } from './svg-string'

const woff2 = readFileSync(join(process.cwd(), 'public', 'fonts', 'Satoshi-Variable.woff2'))

describe('SVG export', () => {
  it('ships a real self-hosted woff2', () => {
    expect(woff2.subarray(0, 4).toString('latin1')).toBe('wOF2')
  })

  it('embeds Satoshi as a data URI right after the opening <svg> tag', () => {
    const b64 = woff2.toString('base64')
    const out = embedFont('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>Hi</text></svg>', b64)
    expect(out.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(out).toMatch(/<svg [^>]*><defs><style>@font-face\{font-family:'Satoshi';src:url\(data:font\/woff2;base64,/)
    expect(out).toContain(b64)
    expect(out).toContain('font-weight:300 900')
    expect(out.indexOf('<defs>')).toBeLessThan(out.indexOf('<text>'))
  })

  it('rejects non-SVG input', () => {
    expect(() => embedFont('<div></div>', 'AAAA')).toThrow(/Not an SVG/)
  })

  it('font-face css is self-contained', () => {
    expect(fontFaceCss('QUJD')).not.toMatch(/https?:/)
  })
})
