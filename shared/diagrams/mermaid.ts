// Mermaid export (spec §9). A faithful structural copy: nodes, groups, links, labels,
// dashed and two-way links, and the highlight. Layout and styling are Mermaid's own.

import type { DiagramNode, DiagramSpec } from './schema.ts'
import { THEMES } from './theme.ts'

function esc(s: string) {
  return s.replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;')
}

function nodeText(n: DiagramNode, index: number, numbered: boolean) {
  const prefix = numbered ? `${String(index + 1).padStart(2, '0')} ` : ''
  return `"<b>${esc(prefix + n.title)}</b>${n.subtitle ? `<br/>${esc(n.subtitle)}` : ''}"`
}

const SHAPE: Record<DiagramNode['kind'], [string, string]> = {
  step: ['[', ']'],
  service: ['[', ']'],
  datastore: ['[(', ')]'],
  external: ['{{', '}}'],
  user: ['([', '])'],
  queue: ['[[', ']]'],
}

export function toMermaid(spec: DiagramSpec): string {
  const dir = spec.template === 'pipeline' ? 'LR' : spec.options.direction
  const numbered = spec.template === 'pipeline' && spec.options.numbered
  const out: string[] = ['---', `title: ${spec.title.replace(/\n/g, ' ')}`, '---', `flowchart ${dir}`]
  const node = (n: DiagramNode, indent: string) => {
    const [a, b] = SHAPE[n.kind]
    out.push(`${indent}${n.id}${a}${nodeText(n, spec.nodes.indexOf(n), numbered)}${b}`)
  }

  const grouped = new Set<string>()
  for (const g of spec.groups) {
    const members = spec.nodes.filter((n) => n.group === g.id)
    if (!members.length) continue
    out.push(`  subgraph ${g.id}["${esc(g.label)}"]`)
    for (const n of members) {
      node(n, '    ')
      grouped.add(n.id)
    }
    out.push('  end')
  }
  for (const n of spec.nodes) if (!grouped.has(n.id)) node(n, '  ')

  for (const l of spec.links) {
    const dashed = l.style === 'dashed' || l.route === 'loop'
    const arrow = l.bidirectional ? (dashed ? '<-.->' : '<-->') : dashed ? '-.->' : '-->'
    out.push(`  ${l.from} ${arrow}${l.label ? `|"${esc(l.label)}"|` : ''} ${l.to}`)
  }

  if (spec.highlight) {
    const t = THEMES[spec.options.theme]
    out.push(`  classDef highlight fill:${t.accent},color:${t.accentFg},stroke:${t.accent}`)
    out.push(`  class ${spec.highlight} highlight`)
  }
  return out.join('\n') + '\n'
}
