// DiagramSpec validator (spec §3). Runs on agent output and on user edits, in the
// client (inline messages) and on the server (before anything is stored). Issues
// carry a path and a plain sentence so the repair prompt can quote them verbatim.

import type { z } from 'zod'
import { DiagramSpec } from './schema.ts'

export type SpecIssue = { path: string; message: string }

export type ValidationResult =
  | { ok: true; spec: DiagramSpec; issues: [] }
  | { ok: false; spec?: undefined; issues: SpecIssue[] }

export const PIPELINE_MIN_NODES = 3
export const PIPELINE_MAX_NODES = 6
export const PIPELINE_MAX_LOOPS = 2

// Pictographs (emoji), minus the few text symbols Unicode also files there.
const EMOJI = /(?![©®™↔-↙])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]|⃣|️/u

export function hasEmoji(text: string) {
  return EMOJI.test(text)
}

function zodIssues(error: z.ZodError): SpecIssue[] {
  return error.issues.map((i) => ({ path: i.path.join('.') || '(root)', message: i.message }))
}

/** Every user-visible string in the spec, with its path. */
function texts(spec: DiagramSpec): [string, string][] {
  const out: [string, string][] = [['title', spec.title]]
  if (spec.subtitle) out.push(['subtitle', spec.subtitle])
  spec.nodes.forEach((n, i) => {
    out.push([`nodes.${i}.title`, n.title])
    if (n.subtitle) out.push([`nodes.${i}.subtitle`, n.subtitle])
  })
  spec.links.forEach((l, i) => l.label && out.push([`links.${i}.label`, l.label]))
  spec.callouts.forEach((c, i) => out.push([`callouts.${i}.text`, c.text]))
  spec.chips.forEach((s, i) => s.items.forEach((c, j) => out.push([`chips.${i}.items.${j}.label`, c.label])))
  spec.groups.forEach((g, i) => out.push([`groups.${i}.label`, g.label]))
  return out
}

/** Structural rules that zod cannot express. Assumes the spec already parsed. */
export function checkRules(spec: DiagramSpec): SpecIssue[] {
  const issues: SpecIssue[] = []
  const add = (path: string, message: string) => issues.push({ path, message })

  const ids = new Set<string>()
  spec.nodes.forEach((n, i) => {
    if (ids.has(n.id)) add(`nodes.${i}.id`, `duplicate node id "${n.id}"`)
    ids.add(n.id)
  })
  const known = (id: string) => ids.has(id)

  const seenPairs = new Set<string>()
  spec.links.forEach((l, i) => {
    if (!known(l.from)) add(`links.${i}.from`, `link references unknown node "${l.from}"`)
    if (!known(l.to)) add(`links.${i}.to`, `link references unknown node "${l.to}"`)
    if (l.from === l.to) add(`links.${i}`, `link from "${l.from}" to itself`)
    const pair = `${l.from}>${l.to}>${l.route}`
    if (seenPairs.has(pair)) add(`links.${i}`, `duplicate link from "${l.from}" to "${l.to}"`)
    seenPairs.add(pair)
  })

  const calloutNodes = new Set<string>()
  spec.callouts.forEach((c, i) => {
    if (!known(c.onNode)) add(`callouts.${i}.onNode`, `callout references unknown node "${c.onNode}"`)
    if (calloutNodes.has(c.onNode)) add(`callouts.${i}.onNode`, `node "${c.onNode}" already has a callout (max 1 per node)`)
    calloutNodes.add(c.onNode)
  })
  const chipNodes = new Set<string>()
  spec.chips.forEach((s, i) => {
    if (!known(s.underNode)) add(`chips.${i}.underNode`, `chips reference unknown node "${s.underNode}"`)
    if (chipNodes.has(s.underNode)) add(`chips.${i}.underNode`, `node "${s.underNode}" already has chips (one set per node)`)
    chipNodes.add(s.underNode)
  })
  if (spec.highlight && !known(spec.highlight)) add('highlight', `highlight references unknown node "${spec.highlight}"`)

  // No orphans: every node takes part in at least one link.
  const linked = new Set(spec.links.flatMap((l) => [l.from, l.to]))
  spec.nodes.forEach((n, i) => {
    if (!linked.has(n.id)) add(`nodes.${i}`, `node "${n.id}" is not connected to anything`)
  })

  if (spec.template === 'pipeline') {
    const n = spec.nodes.length
    if (n < PIPELINE_MIN_NODES || n > PIPELINE_MAX_NODES)
      add('nodes', `a pipeline has ${PIPELINE_MIN_NODES}-${PIPELINE_MAX_NODES} nodes, got ${n}`)
    if (spec.groups.length) add('groups', 'groups are only used by the "system" template')
    spec.nodes.forEach((node, i) => node.group && add(`nodes.${i}.group`, 'groups are only used by the "system" template'))

    const loops = spec.links.filter((l) => l.route === 'loop')
    if (loops.length > PIPELINE_MAX_LOOPS) add('links', `a pipeline has at most ${PIPELINE_MAX_LOOPS} loop links, got ${loops.length}`)

    // The direct links must be exactly nodes[0] -> nodes[1] -> ... -> nodes[n-1].
    const direct = spec.links.filter((l) => l.route !== 'loop')
    const expected = spec.nodes.slice(1).map((node, i) => `${spec.nodes[i].id}>${node.id}`)
    const actual = new Set(direct.map((l) => `${l.from}>${l.to}`))
    const missing = expected.filter((e) => !actual.has(e))
    const extra = [...actual].filter((a) => !expected.includes(a))
    if (missing.length || extra.length) {
      const fmt = (s: string) => s.replace('>', ' -> ')
      add(
        'links',
        'pipeline links must form one chain in node order' +
          (missing.length ? `; missing ${missing.map(fmt).join(', ')}` : '') +
          (extra.length ? `; unexpected ${extra.map(fmt).join(', ')} (use route "loop" for return paths)` : ''),
      )
    }
  } else {
    const groupIds = new Set<string>()
    spec.groups.forEach((g, i) => {
      if (groupIds.has(g.id)) add(`groups.${i}.id`, `duplicate group id "${g.id}"`)
      groupIds.add(g.id)
    })
    spec.nodes.forEach((node, i) => {
      if (node.group && !groupIds.has(node.group)) add(`nodes.${i}.group`, `node "${node.id}" is in unknown group "${node.group}"`)
    })
    spec.links.forEach((l, i) => l.route === 'loop' && add(`links.${i}.route`, 'route "loop" is only used by the "pipeline" template'))
  }

  for (const [path, text] of texts(spec)) if (hasEmoji(text)) add(path, 'emoji are not allowed in diagram text')

  return issues
}

/** Parse + validate. Never throws. */
export function validateSpec(input: unknown): ValidationResult {
  const parsed = DiagramSpec.safeParse(input)
  if (!parsed.success) return { ok: false, issues: zodIssues(parsed.error) }
  const issues = checkRules(parsed.data)
  return issues.length ? { ok: false, issues } : { ok: true, spec: parsed.data, issues: [] }
}

/** Issues as a bullet list, for error messages and the repair prompt. */
export function formatIssues(issues: SpecIssue[]) {
  return issues.map((i) => `- ${i.path}: ${i.message}`).join('\n')
}
