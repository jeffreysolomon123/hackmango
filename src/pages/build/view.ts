// What the Build screen draws, folded from the server's build events: the feed, the
// files the agent has written, and the terminal. Text and code are typed out on screen
// as they arrive (the server sends whole messages and whole files).

import type { Milestone } from '../../../shared/blueprint/schemas'
import type { BuildCheck, BuildEvent, BuildStatus } from '../../../shared/build/schemas'

export type FeedItem =
  | { id: number; kind: 'milestone'; code: string; name: string; goal: string }
  | { id: number; kind: 'task'; code: string; title: string; hours: number }
  | { id: number; kind: 'say'; text: string; shown: number }
  | { id: number; kind: 'user'; text: string }
  | { id: number; kind: 'tool'; tool: string; target: string; meta: string; running: boolean; error: boolean; output: string[]; file: string | null }
  | { id: number; kind: 'result'; code: string; status: 'done' | 'blocked' | 'failed'; summary: string }
  | { id: number; kind: 'check'; check: BuildCheck }
  | { id: number; kind: 'shipped'; code: string; name: string; demoable: string }
  | { id: number; kind: 'notice'; tone: 'warn' | 'err'; text: string }

export type ViewFile = {
  path: string
  lines: string[]
  /** Lines on screen so far; equals lines.length once typed out. */
  shown: number
  /** The lines the latest write changed: [from, to). */
  from: number
  to: number
  state: 'new' | 'modified'
  truncated: boolean
}

export type TermLine = { kind: 'cmd' | 'out' | 'err'; text: string }

export type View = {
  feed: FeedItem[]
  nextId: number
  /** Tool call id -> its index in the feed. */
  tools: Record<string, number>
  files: Record<string, ViewFile>
  /** Paths in the order they were last written. */
  order: string[]
  active: string | null
  term: TermLine[]
  milestone: string | null
  done: string[]
  /** Something is still being typed out. */
  typing: boolean
}

export const EMPTY_VIEW: View = { feed: [], nextId: 1, tools: {}, files: {}, order: [], active: null, term: [], milestone: null, done: [], typing: false }

export type ViewAction =
  | { type: 'reset' }
  /** `instant` skips the typing (used when replaying history after a reload). */
  | { type: 'events'; events: BuildEvent[]; milestones: Milestone[]; instant: boolean }
  | { type: 'tick' }
  | { type: 'open'; path: string }

const MAX_TERM = 500
const splitLines = (s: string) => s.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')

function applyEvents(v: View, events: BuildEvent[], milestones: Milestone[], instant: boolean): View {
  if (!events.length) return v
  const n: View = { ...v, feed: v.feed.slice(), tools: { ...v.tools }, files: { ...v.files }, term: v.term.slice() }
  const push = (item: Record<string, unknown>) => {
    n.feed.push({ id: n.nextId++, ...item } as FeedItem)
    return n.feed.length - 1
  }
  const find = (id: string) => {
    for (const m of milestones) for (const t of m.tasks) if (t.id === id) return { m, t }
    return null
  }

  for (const e of events) {
    switch (e.type) {
      case 'task_start': {
        const hit = find(e.task)
        if (!hit) break
        if (n.milestone !== hit.m.id) {
          n.milestone = hit.m.id
          push({ kind: 'milestone', code: hit.m.id, name: hit.m.name, goal: hit.m.goal })
        }
        push({ kind: 'task', code: hit.t.id, title: hit.t.title, hours: hit.t.hours })
        break
      }
      case 'say':
        push({ kind: 'say', text: e.text, shown: instant ? e.text.length : 0 })
        if (!instant) n.typing = true
        break
      case 'note':
        push({ kind: 'user', text: e.text })
        break
      case 'tool': {
        const file = e.tool === 'Write' || e.tool === 'Edit' ? e.target : null
        n.tools[e.id] = push({ kind: 'tool', tool: e.tool, target: e.target, meta: e.meta, running: true, error: false, output: [], file })
        if (e.tool === 'Bash') n.term.push({ kind: 'cmd', text: e.target })
        break
      }
      case 'tool_done': {
        const at = n.tools[e.id]
        const item = at === undefined ? null : n.feed[at]
        if (!item || item.kind !== 'tool') break
        const output = e.output ? splitLines(e.output) : []
        n.feed[at] = { ...item, running: false, error: e.error, output }
        if (item.tool === 'Bash') for (const text of output) n.term.push({ kind: e.error ? 'err' : 'out', text })
        break
      }
      case 'file': {
        const prev = n.files[e.path]
        const lines = splitLines(e.content)
        // The changed range: what is left after the lines both versions share at the top and bottom.
        let from = 0
        let to = lines.length
        if (prev) {
          const a = prev.lines
          while (from < a.length && from < lines.length && a[from] === lines[from]) from++
          let tail = 0
          while (tail < a.length - from && tail < lines.length - from && a[a.length - 1 - tail] === lines[lines.length - 1 - tail]) tail++
          to = lines.length - tail
        } else if (!e.created) {
          // First sight of a file that already existed: we cannot tell what changed.
          to = 0
        }
        const animate = !instant && to > from
        n.files[e.path] = { path: e.path, lines, shown: animate ? from : lines.length, from, to, state: prev ? prev.state : e.created ? 'new' : 'modified', truncated: e.truncated }
        n.order = [...n.order.filter((p) => p !== e.path), e.path]
        n.active = e.path
        if (animate) n.typing = true
        break
      }
      case 'task_end': {
        const hit = find(e.task)
        push({ kind: 'result', code: e.task, status: e.status, summary: e.summary })
        for (const check of e.checks) push({ kind: 'check', check })
        if (e.status !== 'done' || !hit) break
        if (!n.done.includes(e.task)) n.done = [...n.done, e.task]
        if (hit.m.tasks.every((t) => n.done.includes(t.id))) push({ kind: 'shipped', code: hit.m.id, name: hit.m.name, demoable: hit.m.demoable })
        break
      }
      case 'status': {
        // Anything left "running" when the build stops was cut off with it.
        if (e.status !== 'running') n.feed = n.feed.map((it) => (it.kind === 'tool' && it.running ? { ...it, running: false, error: true } : it))
        const tone = ({ paused: 'warn', failed: 'err' } as Partial<Record<BuildStatus, 'warn' | 'err'>>)[e.status]
        if (tone && e.message) push({ kind: 'notice', tone, text: e.message })
        break
      }
    }
  }
  if (n.term.length > MAX_TERM) n.term = n.term.slice(-MAX_TERM)
  return n
}

/** One animation frame: every message and file still being typed gets a little further. */
function tick(v: View): View {
  let feed = v.feed
  let files = v.files
  let more = false
  for (let k = Math.max(0, v.feed.length - 40); k < v.feed.length; k++) {
    const it = v.feed[k]
    if (it.kind !== 'say' || it.shown >= it.text.length) continue
    if (feed === v.feed) feed = v.feed.slice()
    // Long messages type faster, so nothing takes more than about two seconds.
    const shown = Math.min(it.text.length, it.shown + Math.max(5, Math.ceil(it.text.length / 40)))
    feed[k] = { ...it, shown }
    more ||= shown < it.text.length
  }
  for (const f of Object.values(v.files)) {
    if (f.shown >= f.lines.length) continue
    if (files === v.files) files = { ...v.files }
    const next = f.shown + Math.max(1, Math.ceil((f.to - f.from) / 30))
    const shown = next >= f.to ? f.lines.length : next
    files[f.path] = { ...f, shown }
    more ||= shown < f.lines.length
  }
  if (feed === v.feed && files === v.files) return v.typing ? { ...v, typing: false } : v
  return { ...v, feed, files, typing: more }
}

export function reduceView(v: View, a: ViewAction): View {
  switch (a.type) {
    case 'reset':
      return EMPTY_VIEW
    case 'events':
      return applyEvents(v, a.events, a.milestones, a.instant)
    case 'tick':
      return tick(v)
    case 'open':
      return v.files[a.path] && v.active !== a.path ? { ...v, active: a.path } : v
  }
}

/** What the agent is doing right now, for the status line under the feed. */
export function activityOf(v: View): string {
  const last = v.feed.at(-1)
  if (last?.kind === 'tool' && last.running) {
    const verb = ({ Read: 'Reading', Write: 'Writing', Edit: 'Editing', Bash: 'Running', Grep: 'Searching for', Glob: 'Listing', WebSearch: 'Searching the web for', WebFetch: 'Reading' } as Record<string, string>)[last.tool]
    return `${verb ?? last.tool} ${last.target}`.trim()
  }
  return 'Thinking'
}
