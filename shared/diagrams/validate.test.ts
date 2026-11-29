import { describe, expect, it } from 'vitest'
import { FIXTURES, pipelineReference, systemWebApp } from './fixtures.ts'
import { DiagramSpec, type DiagramSpecInput } from './schema.ts'
import { formatIssues, hasEmoji, validateSpec } from './validate.ts'

const clone = <T>(v: T): T => structuredClone(v)

function expectIssue(input: unknown, match: RegExp) {
  const r = validateSpec(input)
  expect(r.ok, 'expected the spec to be rejected').toBe(false)
  expect(formatIssues(r.issues)).toMatch(match)
}

describe('DiagramSpec schema', () => {
  it('accepts every fixture', () => {
    for (const [name, spec] of Object.entries(FIXTURES)) {
      const r = validateSpec(spec)
      expect(r.ok, `${name}: ${formatIssues(r.issues)}`).toBe(true)
    }
  })

  it('applies defaults, including nested option defaults', () => {
    const spec = DiagramSpec.parse({ ...pipelineReference, options: undefined })
    expect(spec.options).toEqual({ numbered: true, theme: 'light', direction: 'LR' })
    expect(spec.links[0].style).toBe('solid')
    expect(spec.links[0].route).toBe('direct')
    expect(spec.nodes[0].evidence).toEqual([])
  })

  it.each([
    ['title over 24 chars', (s: DiagramSpecInput) => (s.nodes[0].title = 'x'.repeat(25)), /nodes\.0\.title/],
    ['subtitle over 48 chars', (s: DiagramSpecInput) => (s.nodes[0].subtitle = 'x'.repeat(49)), /nodes\.0\.subtitle/],
    ['label over 18 chars', (s: DiagramSpecInput) => (s.links[0].label = 'x'.repeat(19)), /links\.0\.label/],
    ['callout over 40 chars', (s: DiagramSpecInput) => (s.callouts![0].text = 'x'.repeat(41)), /callouts\.0\.text/],
    ['chip over 16 chars', (s: DiagramSpecInput) => (s.chips![0].items[0].label = 'x'.repeat(17)), /chips\.0\.items\.0\.label/],
    ['more than 4 chips', (s: DiagramSpecInput) => (s.chips![1].items = Array.from({ length: 5 }, (_, i) => ({ label: `c${i}` }))), /chips\.1\.items/],
    ['more than 3 callouts', (s: DiagramSpecInput) => s.callouts!.push({ onNode: 'push', text: 'four' }), /callouts/],
    ['bad id characters', (s: DiagramSpecInput) => (s.nodes[0].id = 'Push Step'), /nodes\.0\.id/],
    ['unknown kind', (s: DiagramSpecInput) => ((s.nodes[0] as { kind: string }).kind = 'robot'), /nodes\.0\.kind/],
    ['wrong version', (s: DiagramSpecInput) => ((s as { version: number }).version = 2), /version/],
  ])('rejects %s (zod)', (_name, mutate, match) => {
    const s = clone(pipelineReference)
    mutate(s)
    expectIssue(s, match)
  })
})

describe('validator rules', () => {
  it('rejects duplicate node ids', () => {
    const s = clone(pipelineReference)
    s.nodes[1].id = 'push'
    expectIssue(s, /duplicate node id "push"/)
  })

  it('rejects links, callouts, chips and highlight that reference unknown nodes', () => {
    let s = clone(pipelineReference)
    s.links[0].to = 'nowhere'
    expectIssue(s, /unknown node "nowhere"/)
    s = clone(pipelineReference)
    s.callouts![0].onNode = 'ghost'
    expectIssue(s, /callout references unknown node "ghost"/)
    s = clone(pipelineReference)
    s.chips![0].underNode = 'ghost'
    expectIssue(s, /chips reference unknown node "ghost"/)
    s = clone(pipelineReference)
    s.highlight = 'ghost'
    expectIssue(s, /highlight references unknown node/)
  })

  it('rejects self-links', () => {
    const s = clone(systemWebApp)
    s.links.push({ from: 'api', to: 'api' })
    expectIssue(s, /link from "api" to itself/)
  })

  it('rejects orphan nodes', () => {
    const s = clone(systemWebApp)
    s.nodes.push({ id: 'lonely', kind: 'service', title: 'Lonely' })
    expectIssue(s, /"lonely" is not connected/)
  })

  it('rejects two callouts or two chip sets on one node', () => {
    let s = clone(pipelineReference)
    s.callouts![1].onNode = 'build'
    expectIssue(s, /already has a callout/)
    s = clone(pipelineReference)
    s.chips![1].underNode = 'build'
    expectIssue(s, /already has chips/)
  })

  it('pipeline: 3-6 nodes', () => {
    const s = clone(pipelineReference)
    s.nodes = s.nodes.slice(0, 2)
    s.links = [{ from: 'push', to: 'build' }]
    s.callouts = []
    s.chips = []
    s.highlight = undefined
    expectIssue(s, /pipeline has 3-6 nodes, got 2/)
  })

  it('pipeline: direct links must be one chain in node order', () => {
    const s = clone(pipelineReference)
    s.links[1] = { from: 'build', to: 'stage' }
    expectIssue(s, /missing build -> check.*unexpected build -> stage/)
  })

  it('pipeline: no groups, at most two loops', () => {
    let s = clone(pipelineReference)
    s.groups = [{ id: 'g', label: 'Group' }]
    expectIssue(s, /groups are only used by the "system" template/)
    s = clone(pipelineReference)
    s.links.push({ from: 'stage', to: 'build', route: 'loop' }, { from: 'check', to: 'push', route: 'loop' })
    expectIssue(s, /at most 2 loop links, got 3/)
  })

  it('system: groups referenced by nodes must exist; no loop routes', () => {
    let s = clone(systemWebApp)
    s.nodes[1].group = 'frontend'
    expectIssue(s, /unknown group "frontend"/)
    s = clone(systemWebApp)
    s.links[0].route = 'loop'
    expectIssue(s, /only used by the "pipeline" template/)
  })

  it('rejects emoji in any text', () => {
    const s = clone(pipelineReference)
    s.callouts![0].text = 'Fast \u{1F680}'
    expectIssue(s, /callouts\.0\.text: emoji are not allowed/)
    expect(hasEmoji('Plain text, (c) 2025 and arrows →')).toBe(false)
    expect(hasEmoji('Ship it ✅')).toBe(true)
  })

  it('never throws on garbage', () => {
    for (const junk of [null, 42, 'spec', [], {}, { version: 1 }]) expect(validateSpec(junk).ok).toBe(false)
  })
})
