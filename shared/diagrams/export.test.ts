import { describe, expect, it } from 'vitest'
import { FIXTURES } from './fixtures.ts'
import { toMermaid } from './mermaid.ts'
import { DiagramSpec } from './schema.ts'
import { THEMES, contrast } from './theme.ts'

describe('Mermaid export', () => {
  it('pipeline-reference', () => {
    expect(toMermaid(DiagramSpec.parse(FIXTURES['pipeline-reference']))).toMatchSnapshot()
  })
  it('system-web-app (groups, shapes per kind, dashed links)', () => {
    expect(toMermaid(DiagramSpec.parse(FIXTURES['system-web-app']))).toMatchSnapshot()
  })
  it('escapes quotes and angle brackets', () => {
    const spec = DiagramSpec.parse({
      ...FIXTURES['pipeline-reference'],
      nodes: FIXTURES['pipeline-reference'].nodes.map((n, i) => (i === 0 ? { ...n, title: 'Say "hi" <now>' } : n)),
    })
    const out = toMermaid(spec)
    expect(out).toContain('Say #quot;hi#quot; #lt;now#gt;')
    expect(out).not.toContain('"hi"')
  })
})

describe('diagram themes', () => {
  // WCAG AA: 4.5:1 for text, 3:1 for meaningful graphics (connectors, borders of external nodes).
  for (const [name, t] of Object.entries(THEMES)) {
    it(`${name}: text and lines meet AA`, () => {
      for (const surface of [t.bg, t.surface, t.groupFill]) {
        expect(contrast(t.fg, surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t.fg2, surface)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t.fg3, surface)).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrast(t.accentFg, t.accent)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accentFg2, t.accent)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.connector, t.bg)).toBeGreaterThanOrEqual(3)
    })
  }
})
