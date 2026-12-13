// Measured token use per agent and call kind, kept in ~/.hackmango/tokens.json so
// projections improve with every real call. Agents are kept apart (Claude Code,
// Codex and Antigravity use very different amounts for the same step). Only real
// adapters report usage; the mock reports none, so canned runs never skew it.

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { CALL_KINDS, kindOfTag, totalTokens, type CallKind, type TokenRates, type TokenUsage } from '../../shared/tokens.ts'

type Entry = { calls: number; tokens: number }
type AgentBook = { kinds: Partial<Record<CallKind, Entry>>; total: number }
type LedgerFile = { agents: Record<string, AgentBook> }

/**
 * Averages lean towards recent calls: past this many calls of a kind, older ones
 * are scaled down so a change in prompts or models shows up quickly.
 */
const WINDOW = 50

function readBook(raw: unknown): AgentBook {
  const o = (raw ?? {}) as Partial<AgentBook>
  const kinds: AgentBook['kinds'] = {}
  for (const k of CALL_KINDS) {
    const e = o.kinds?.[k]
    if (e && Number.isFinite(e.calls) && Number.isFinite(e.tokens) && e.calls > 0) kinds[k] = { calls: e.calls, tokens: e.tokens }
  }
  return { kinds, total: Number.isFinite(o.total) ? Number(o.total) : 0 }
}

export class TokenLedger {
  private readonly file: string | null
  private data: LedgerFile = { agents: {} }
  private loaded: Promise<void>
  private writing: Promise<unknown> = Promise.resolve()
  private session = 0

  /** `dir` null keeps everything in memory (tests). */
  constructor(dir: string | null) {
    this.file = dir ? join(dir, 'tokens.json') : null
    this.loaded = this.load()
  }

  private async load() {
    if (!this.file) return
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8')) as Record<string, unknown>
      const agents: Record<string, AgentBook> = {}
      if (raw.agents && typeof raw.agents === 'object')
        for (const [name, book] of Object.entries(raw.agents as Record<string, unknown>)) agents[name] = readBook(book)
      else if (raw.kinds) agents['claude-code'] = readBook(raw) // first version: Claude Code only
      this.data = { agents }
    } catch {
      /* first run or unreadable: start empty */
    }
  }

  async record(agent: string, tag: string, usage: TokenUsage) {
    await this.loaded
    const n = totalTokens(usage)
    this.session += n
    const book = (this.data.agents[agent] ??= { kinds: {}, total: 0 })
    book.total += n
    const kind = kindOfTag(tag)
    if (kind) {
      const e = book.kinds[kind] ?? { calls: 0, tokens: 0 }
      if (e.calls >= WINDOW) {
        const keep = (WINDOW - 1) / e.calls
        e.calls *= keep
        e.tokens *= keep
      }
      e.calls += 1
      e.tokens += n
      book.kinds[kind] = e
    }
    this.save()
  }

  private save() {
    if (!this.file) return
    const file = this.file
    const body = JSON.stringify(this.data, null, 2)
    this.writing = this.writing
      .then(async () => {
        await mkdir(join(file, '..'), { recursive: true })
        await writeFile(file + '.tmp', body)
        await rename(file + '.tmp', file)
      })
      .catch(() => {})
  }

  /** Resolves once every pending write has landed. */
  flush() {
    return this.writing
  }

  /** Averages for one agent; `spent.total` counts every agent on this machine. */
  async stats(agent: string): Promise<{ rates: TokenRates; spent: { session: number; total: number } }> {
    await this.loaded
    const rates: TokenRates = {}
    for (const [k, e] of Object.entries(this.data.agents[agent]?.kinds ?? {}) as [CallKind, Entry][])
      rates[k] = { calls: Math.round(e.calls), avgTokens: Math.round(e.tokens / e.calls) }
    const total = Object.values(this.data.agents).reduce((a, b) => a + b.total, 0)
    return { rates, spent: { session: this.session, total } }
  }
}
