// Deck through the real HTTP API on the mock agent: Finder run -> select -> blueprint -> deck.

import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BlueprintResponse } from '../../shared/blueprint/schemas.ts'
import type { DeckChatState } from '../../shared/deck/chat.ts'
import { applyDeckEdit } from '../../shared/deck/edit.ts'
import { Deck, type DeckResponse, type DeckStatus } from '../../shared/deck/schemas.ts'
import { FinalistsOutput } from '../../shared/finder/schemas.ts'
import { validCreateRun, validInputs } from '../../shared/finder/schemas.fixtures.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { blueprintResponders } from '../blueprint/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { stagesDir } from '../storage/runs.ts'
import { startServer } from '../test-utils.ts'
import { deckResponders } from './mock.ts'

async function setup(mock: MockOptions = {}) {
  const adapter = new MockAdapter({ delayMs: [0, 0], responders: { ...mockResponders, ...blueprintResponders, ...deckResponders }, ...mock })
  const s = await startServer({ agent: { adapter } })
  const projectPath = join(s.home, 'proj')
  await mkdir(projectPath, { recursive: true })
  const open = await s.call('POST', '/api/project/open', { path: projectPath })
  return { ...s, adapter, root: open.body.project.path as string }
}
type S = Awaited<ReturnType<typeof setup>>

const poll = async <T>(fn: () => Promise<T>, ok: (t: T) => boolean, timeoutMs = 20_000) => {
  const until = Date.now() + timeoutMs
  for (;;) {
    const v = await fn()
    if (ok(v)) return v
    if (Date.now() > until) throw new Error(`timed out: ${JSON.stringify(v).slice(0, 300)}`)
    await new Promise((r) => setTimeout(r, 25))
  }
}

async function withBlueprint(s: S) {
  const created = await s.call('POST', '/api/finder/runs', { ...validCreateRun, mode: 'open', depth: 'quick', inputs: { ...validInputs, hackathonUrl: null, hackathonText: null } })
  const id = created.body.runId as string
  await s.call('POST', `/api/finder/runs/${id}/start`, {})
  await poll(() => s.call('GET', `/api/finder/runs/${id}`), (r) => ['done', 'failed', 'interrupted'].includes(r.body.run.status))
  const fin = FinalistsOutput.parse(JSON.parse(await readFile(join(stagesDir(s.root, id), '08-finalists.json'), 'utf8')))
  await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: fin.finalists.find((x) => x.recommended)!.candidateId })
  await s.call('POST', '/api/blueprint/start', {})
  return poll(async () => (await s.call('GET', '/api/blueprint')).body as BlueprintResponse, (b) => b.state?.status === 'done')
}

const deck = async (s: S) => (await s.call('GET', '/api/deck')).body as DeckResponse
const until = (s: S, statuses: DeckStatus[]) => poll(() => deck(s), (d) => !!d.state && statuses.includes(d.state.status))

describe('deck', () => {
  it('needs a finished blueprint', async () => {
    const s = await setup()
    expect(await deck(s)).toMatchObject({ ready: false, state: null, deck: null })
    expect((await s.call('POST', '/api/deck/start', {})).status).toBe(409)
  })

  it('drafts a deck from the blueprint, with no tools, on the strong tier', async () => {
    const s = await setup()
    const bp = await withBlueprint(s)
    expect(await deck(s)).toMatchObject({ ready: true, state: null, deck: null })
    expect((await s.call('POST', '/api/deck/start', {})).body.state.status).toBe('running')
    const d = await until(s, ['done', 'failed'])
    expect(d.state!.status).toBe('done')
    const saved = Deck.parse(d.deck)
    expect(saved.title).toBe(bp.strategy!.productName)
    // Laid out as editable elements, in the theme the agent picked.
    expect(saved.theme.preset).toBe('midnight')
    expect(saved.slides.every((x) => x.elements.length > 0)).toBe(true)
    expect(saved.slides.find((x) => x.layout === 'media')!.elements.some((e) => e.type === 'image' && e.src === '')).toBe(true)
    expect(saved.slides.filter((x) => x.layout === 'demo')).toHaveLength(1)
    expect(new Set(saved.slides.map((x) => x.id)).size).toBe(saved.slides.length)
    expect(saved.slides.reduce((a, x) => a + x.seconds, 0)).toBeLessThanOrEqual(saved.limitSec)

    const call = s.adapter.calls.find((c) => c.tag === 'deck')!
    expect(call.allowedTools).toEqual([])
    expect(call.model).toBe('opus')
    expect(call.prompt).toContain(bp.strategy!.pitch)
    expect(call.prompt).toContain('No build has been started yet')
  })

  it('saves edits, rejects a broken deck, and a failed redraft keeps the edited deck', async () => {
    const s = await setup({ script: { deck: ['ok', 'invalid-schema', 'invalid-schema'] } })
    await withBlueprint(s)
    await s.call('POST', '/api/deck/start', {})
    const first = (await until(s, ['done'])).deck!

    const retitle = (sl: Deck['slides'][number]) => ({ ...sl, elements: sl.elements.map((e) => (e.type === 'text' && e.font === 'heading' ? { ...e, text: 'Our own title' } : e)) })
    const headingOf = (d: Deck) => d.slides[0].elements.find((e) => e.type === 'text' && e.font === 'heading')
    const edited = { ...first, slides: [retitle(first.slides[0]), ...first.slides.slice(1)] }
    expect((await s.call('POST', '/api/deck/save', { deck: edited })).status).toBe(200)
    expect(headingOf((await deck(s)).deck!)).toMatchObject({ text: 'Our own title' })
    expect((await s.call('POST', '/api/deck/save', { deck: { ...first, slides: [] } })).status).toBe(400)

    await s.call('POST', '/api/deck/start', {})
    const failed = await until(s, ['done', 'failed'])
    expect(failed.state!.status).toBe('failed')
    expect(failed.state!.message).toMatch(/deck format/)
    expect(headingOf(failed.deck!)).toMatchObject({ text: 'Our own title' })
  })

  it('cancel stops a running draft', async () => {
    const s = await setup({ script: { deck: ['hang'] } })
    await withBlueprint(s)
    await s.call('POST', '/api/deck/start', {})
    expect((await s.call('POST', '/api/deck/cancel', {})).body.state.status).toBe('cancelled')
    expect((await deck(s)).deck).toBeNull()
  })

  it('flags the deck as stale once the blueprint is redrafted', async () => {
    const s = await setup()
    await withBlueprint(s)
    await s.call('POST', '/api/deck/start', {})
    expect((await until(s, ['done'])).stale).toBe(false)
    await s.call('POST', '/api/blueprint/start', { fresh: true })
    await poll(async () => (await s.call('GET', '/api/blueprint')).body as BlueprintResponse, (b) => b.state?.status === 'done')
    expect((await deck(s)).stale).toBe(true)
  })

  it('reads a deck saved in the old content-only format as editable elements', () => {
    const legacy = {
      title: 'Relay',
      tagline: '',
      limitSec: 180,
      slides: [{ id: 's1', layout: 'bullets', kicker: null, title: 'Old title', body: null, stat: null, points: ['One', 'Two'], notes: 'say this', seconds: 20 }],
    }
    const d = Deck.parse(legacy)
    expect(d.theme.preset).toBe('midnight')
    expect(d.slides[0]).toMatchObject({ id: 's1', layout: 'bullets', notes: 'say this', seconds: 20 })
    const texts = d.slides[0].elements.flatMap((e) => (e.type === 'text' ? [e.text] : []))
    expect(texts).toContain('Old title')
    expect(texts).toContain('One\nTwo')
  })

  it('stores uploaded pictures and serves them back, and refuses anything else', async () => {
    const s = await setup()
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
    const up = await fetch(s.base + '/api/deck/assets', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: png })
    expect(up.status).toBe(201)
    const { url } = (await up.json()) as { url: string }
    expect(url).toMatch(/^\/api\/deck\/assets\/[0-9a-f]{24}\.png$/)
    const back = await fetch(s.base + url)
    expect(back.status).toBe(200)
    expect(Buffer.from(await back.arrayBuffer()).equals(png)).toBe(true)
    const svg = await fetch(s.base + '/api/deck/assets', { method: 'POST', headers: { 'Content-Type': 'image/svg+xml' }, body: '<svg/>' })
    expect(svg.status).toBe(400)
    expect((await fetch(s.base + '/api/deck/assets/..%2F..%2Fconfig.json')).status).toBe(404)
  })

  it("chat answers, and its edits keep the team's design on slides it only rewords", async () => {
    const s = await setup()
    await withBlueprint(s)
    expect((await s.call('POST', '/api/deck/chat', { message: 'make it punchier' })).status).toBe(409) // no deck yet
    await s.call('POST', '/api/deck/start', {})
    const first = (await until(s, ['done'])).deck!
    const chat = async () => (await s.call('GET', '/api/deck/chat')).body.chat as DeckChatState
    const answered = () => poll(chat, (c) => c.status !== 'thinking')

    await s.call('POST', '/api/deck/chat', { message: 'Why is the demo so long?' })
    expect((await answered()).messages.at(-1)!.edit).toBeNull()

    // The team moved the title on slide 1 before asking for a change.
    const moved = { ...first, slides: first.slides.map((sl, i) => (i === 0 ? { ...sl, elements: sl.elements.map((e) => ({ ...e, x: e.x + 1 })) } : sl)) }
    await s.call('POST', '/api/deck/save', { deck: moved })
    await s.call('POST', '/api/deck/chat', { message: 'Sharpen the opening and add an ask', slideId: first.slides[1].id })
    const c = await answered()
    const edit = c.messages.at(-1)!.edit!
    expect(edit.slides).not.toBeNull()
    const prompt = s.adapter.calls.filter((x) => x.tag === 'deck:chat').at(-1)!.prompt
    expect(prompt).toContain(`<open_slide>\n${first.slides[1].id}\n</open_slide>`)

    const next = applyDeckEdit(Deck.parse(moved), edit)
    expect(next.slides).toHaveLength(first.slides.length + 1)
    // Reworded, not rebuilt: positions kept, text changed.
    expect(next.slides[0].elements.map((e) => e.x)).toEqual(moved.slides[0].elements.map((e) => e.x))
    expect(JSON.stringify(next.slides[0])).toContain(', now')
    expect(next.slides.at(-1)!.layout).toBe('close')
    expect(Deck.parse(next)).toBeTruthy()

    expect((await s.call('POST', '/api/deck/chat/mark', { editId: edit.id, applied: true })).body.chat.messages.at(-1).edit.appliedAt).not.toBeNull()

    await s.call('POST', '/api/deck/chat', { message: 'Use a light theme' })
    const themed = applyDeckEdit(next, (await answered()).messages.at(-1)!.edit!)
    expect(themed.theme.preset).toBe('paper')
    expect(themed.slides).toEqual(next.slides)
  })
})
