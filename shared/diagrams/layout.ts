// One entry point for both templates.

import { layoutPipeline } from './layout-pipeline.ts'
import { layoutSystem, type ElkEngine } from './layout-system.ts'
import type { LayoutCtx } from './parts.ts'
import type { DiagramSpec } from './schema.ts'
import type { Scene } from './scene.ts'

export async function layoutDiagram(spec: DiagramSpec, ctx: LayoutCtx, elk: ElkEngine): Promise<Scene> {
  return spec.template === 'pipeline' ? layoutPipeline(spec, ctx) : layoutSystem(spec, ctx, elk)
}

/** Plain-language description for the SVG's <desc> (spec §4.3). */
export function describeSpec(spec: DiagramSpec): string {
  const title = new Map(spec.nodes.map((n) => [n.id, n.title]))
  const parts: string[] = []
  if (spec.template === 'pipeline') {
    parts.push(`A ${spec.nodes.length}-step pipeline: ${spec.nodes.map((n) => n.title).join(', then ')}.`)
  } else {
    const groups = spec.groups
      .map((g) => ({ g, members: spec.nodes.filter((n) => n.group === g.id) }))
      .filter((x) => x.members.length)
    parts.push(`A system of ${spec.nodes.length} components.`)
    for (const { g, members } of groups) parts.push(`${g.label}: ${members.map((n) => n.title).join(', ')}.`)
  }
  const links = spec.links
    .filter((l) => spec.template === 'system' || l.route === 'loop' || l.label)
    .map((l) => `${title.get(l.from)} ${l.bidirectional ? 'and' : 'to'} ${title.get(l.to)}${l.label ? ` (${l.label})` : ''}${l.route === 'loop' ? ', looping back' : ''}`)
  if (links.length) parts.push(`Connections: ${links.join('; ')}.`)
  if (spec.highlight && title.has(spec.highlight)) parts.push(`Highlighted: ${title.get(spec.highlight)}.`)
  return parts.join(' ')
}
