// Intake through the real HTTP API on the mock agent: parse, confirm, Finder reuse.

import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { HackathonContext } from '../../shared/finder/schemas.ts'
import { validInputs } from '../../shared/finder/schemas.fixtures.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { startServer } from '../test-utils.ts'
import type { IntakeResponse } from '../../shared/intake/schemas.ts'
import type { PageReader } from '../web/page-text.ts'

async function setup(mock: MockOptions = {}, readPages?: PageReader) {
  const adapter = new MockAdapter({ delayMs: [0, 0], responders: mockResponders, ...mock })
  const s = await startServer({ agent: { adapter }, readPages })
  const projectPath = join(s.home, 'proj')
  await mkdir(projectPath, { recursive: true })
  const open = await s.call('POST', '/api/project/open', { path: projectPath })
  return { ...s, adapter, root: open.body.project.path as string }
}
type S = Awaited<ReturnType<typeof setup>>

const get = async (s: S) => (await s.call('GET', '/api/intake')).body as IntakeResponse
async function settle(s: S) {
  const until = Date.now() + 10_000
  for (;;) {
    const b = await get(s)
    if (b.state && b.state.status !== 'running') return b
    if (Date.now() > until) throw new Error('intake parse did not finish')
    await new Promise((r) => setTimeout(r, 20))
  }
}

const URL_ = 'https://example-hackathon.dev/2026'

describe('intake', () => {
  it('validates the source', async () => {
    const s = await setup()
    expect((await s.call('POST', '/api/intake/parse', {})).status).toBe(400)
    expect((await s.call('POST', '/api/intake/parse', { url: 'not a link' })).status).toBe(400)
  })

  it('parses a link with web tools, then the user confirms an edited copy', async () => {
    const s = await setup()
    const started = await s.call('POST', '/api/intake/parse', { url: URL_ })
    expect(started.status).toBe(200)
    const b = await settle(s)
    expect(b.state!.status).toBe('done')
    expect(b.parsed!.judgingCriteria.length).toBeGreaterThan(0)
    expect(b.parsed!.prizes.length).toBeGreaterThan(0)
    expect(b.confirmed).toBeNull()
    expect(b.state!.activity.length).toBeGreaterThan(0)

    const call = s.adapter.calls.find((c) => c.tag === 'context')!
    expect(call.allowedTools).toEqual(['WebSearch', 'WebFetch'])
    expect(call.prompt).toContain(URL_)

    const edited = { ...b.parsed!, name: 'Edited name' }
    expect((await s.call('POST', '/api/intake/confirm', { hackathonContext: edited })).status).toBe(200)
    const file = HackathonContext.parse(JSON.parse(await readFile(join(s.root, '.hackmango', 'hackathon.json'), 'utf8')))
    expect(file.name).toBe('Edited name')
    expect((await get(s)).confirmed!.name).toBe('Edited name')
  })

  it('when the server can read the page, the agent gets its text and no web tools', async () => {
    const judging = 'Judging Criteria: Creativity 10 points, Usefulness 20 points. '.repeat(40)
    const reader: PageReader = async (url) => [
      { url, status: 200, text: judging },
      { url: url + 'rules', status: 200, text: 'Prizes: Mac Studio' },
    ]
    const s = await setup({}, reader)
    await s.call('POST', '/api/intake/parse', { url: URL_ })
    const b = await settle(s)
    const call = s.adapter.calls.find((c) => c.tag === 'context')!
    expect(call.allowedTools).toEqual([])
    expect(call.prompt).toContain('Creativity 10 points')
    expect(call.prompt).toContain('Prizes: Mac Studio')
    expect(call.prompt).toContain('do not fetch these pages again')
    expect(b.state!.activity.filter((a) => a.tool === 'Read')).toHaveLength(2)
  })

  it('when the page yields almost no text (JS-only), the agent falls back to web tools', async () => {
    const s = await setup({}, async (url) => [{ url, status: 200, text: 'Loading…' }])
    await s.call('POST', '/api/intake/parse', { url: URL_ })
    await settle(s)
    expect(s.adapter.calls.find((c) => c.tag === 'context')!.allowedTools).toEqual(['WebSearch', 'WebFetch'])
  })

  it('pasted text only: no web tools', async () => {
    const s = await setup()
    await s.call('POST', '/api/intake/parse', { text: 'Rules: build civic tools. Judging: impact 50%.' })
    await settle(s)
    expect(s.adapter.calls.find((c) => c.tag === 'context')!.allowedTools).toEqual([])
  })

  it('agent failures end as failed with a human message', async () => {
    const s = await setup({ script: { context: ['quota'] } })
    await s.call('POST', '/api/intake/parse', { url: URL_ })
    const b = await settle(s)
    expect(b.state!.status).toBe('failed')
    expect(b.state!.message).toMatch(/usage limit/)
  })

  it('the Finder reuses confirmed details for the same link: no context call, no gate', async () => {
    const s = await setup()
    await s.call('POST', '/api/intake/parse', { url: URL_ })
    const b = await settle(s)
    await s.call('POST', '/api/intake/confirm', { hackathonContext: { ...b.parsed!, name: 'From intake' } })
    const before = s.adapter.calls.filter((c) => c.tag === 'context').length

    const created = await s.call('POST', '/api/finder/runs', {
      mode: 'theme',
      depth: 'quick',
      inputs: { ...validInputs, hackathonUrl: URL_ + '/' },
    })
    const id = created.body.runId as string
    await s.call('POST', `/api/finder/runs/${id}/start`, {})
    const until = Date.now() + 20_000
    let run
    for (;;) {
      run = (await s.call('GET', `/api/finder/runs/${id}`)).body
      if (['done', 'failed', 'waiting', 'interrupted'].includes(run.run.status)) break
      if (Date.now() > until) throw new Error('finder run stuck')
      await new Promise((r) => setTimeout(r, 25))
    }
    expect(run.run.status).toBe('done')
    expect(run.outputs['01-context.json'].name).toBe('From intake')
    expect(s.adapter.calls.filter((c) => c.tag === 'context').length).toBe(before)
  })
})
