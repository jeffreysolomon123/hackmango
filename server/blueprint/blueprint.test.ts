// Blueprint through the real HTTP API on the mock agent: Finder run -> select -> draft.

import { mkdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BlueprintPlan, BlueprintStrategy, type BlueprintResponse, type BlueprintStatus } from '../../shared/blueprint/schemas.ts'
import { FinalistsOutput } from '../../shared/finder/schemas.ts'
import { validCreateRun, validInputs } from '../../shared/finder/schemas.fixtures.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { stagesDir } from '../storage/runs.ts'
import { startServer } from '../test-utils.ts'
import { blueprintResponders } from './mock.ts'

async function setup(mock: MockOptions = {}) {
  const adapter = new MockAdapter({ delayMs: [0, 0], responders: { ...mockResponders, ...blueprintResponders }, ...mock })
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

/** A finished quick Finder run with its recommended finalist selected. */
async function selectProblem(s: S, pick: 'recommended' | 'other' = 'recommended') {
  const created = await s.call('POST', '/api/finder/runs', {
    ...validCreateRun,
    mode: 'open',
    depth: 'quick',
    inputs: { ...validInputs, hackathonUrl: null, hackathonText: null },
  })
  const id = created.body.runId as string
  await s.call('POST', `/api/finder/runs/${id}/start`, {})
  await poll(() => s.call('GET', `/api/finder/runs/${id}`), (r) => ['done', 'failed', 'interrupted'].includes(r.body.run.status))
  const fin = FinalistsOutput.parse(JSON.parse(await readFile(join(stagesDir(s.root, id), '08-finalists.json'), 'utf8')))
  const f = pick === 'recommended' ? fin.finalists.find((x) => x.recommended)! : fin.finalists.find((x) => !x.recommended)!
  expect((await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: f.candidateId })).status).toBe(200)
  return f.candidateId
}

const blueprint = async (s: S) => (await s.call('GET', '/api/blueprint')).body as BlueprintResponse
const until = (s: S, statuses: BlueprintStatus[]) => poll(() => blueprint(s), (b) => !!b.state && statuses.includes(b.state.status))

describe('blueprint', () => {
  it('refuses to start without a chosen problem', async () => {
    const s = await setup()
    expect((await s.call('POST', '/api/blueprint/start', {})).status).toBe(409)
    expect((await blueprint(s)).state).toBeNull()
  })

  it('drafts strategy then plan, and writes the brief for the coding agent', async () => {
    const s = await setup()
    await selectProblem(s)
    const started = await s.call('POST', '/api/blueprint/start', {})
    expect(started.status).toBe(200)
    expect(started.body.state.status).toBe('running')

    const b = await until(s, ['done', 'failed'])
    expect(b.state!.status).toBe('done')
    expect(b.stale).toBe(false)
    expect(BlueprintStrategy.parse(b.strategy).features.some((f) => f.priority === 'must')).toBe(true)
    expect(BlueprintPlan.parse(b.plan).milestones.length).toBeGreaterThanOrEqual(2)
    expect(b.state!.steps.strategy.status).toBe('done')
    expect(b.state!.steps.plan.status).toBe('done')
    expect(b.state!.activity.length).toBeGreaterThan(0)

    const brief = await readFile(b.briefPath!, 'utf8')
    expect(brief).toContain('## Milestones')
    expect(brief).toContain('T1 ·')
    expect(brief).toContain('## Rules for the coding agent')

    // Blueprint agents only get web tools, and use the strong tier.
    const calls = s.adapter.calls.filter((c) => c.tag.startsWith('blueprint:'))
    expect(calls.map((c) => c.tag)).toEqual(['blueprint:strategy', 'blueprint:plan'])
    for (const c of calls) {
      expect(c.allowedTools).toEqual(['WebSearch', 'WebFetch'])
      expect(c.model).toBe('opus')
    }
    // The plan prompt carries the locked strategy.
    expect(calls[1].prompt).toContain(b.strategy!.productName)
  })

  it('reveals its own brief file in the file manager, and only once one exists', async () => {
    const s = await setup()
    expect((await s.call('POST', '/api/blueprint/reveal', {})).status).toBe(404)
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const b = await until(s, ['done', 'failed'])
    // A path in the body is ignored: the server only ever reveals BLUEPRINT.md.
    const r = await s.call('POST', '/api/blueprint/reveal', { path: 'C:/Windows/System32' })
    expect(r.status).toBe(200)
    expect(s.revealed).toEqual([b.briefPath])
  })

  it('a failed plan step keeps the strategy; continuing only redrafts the plan', async () => {
    const s = await setup({ script: { 'blueprint:plan': ['invalid-schema', 'invalid-schema'] } })
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const failed = await until(s, ['done', 'failed'])
    expect(failed.state!.status).toBe('failed')
    expect(failed.state!.steps.strategy.status).toBe('done')
    expect(failed.state!.steps.plan.status).toBe('failed')
    expect(failed.strategy).not.toBeNull()
    await stat(join(s.root, '.hackmate', 'blueprint', 'plan.raw.txt'))

    await s.call('POST', '/api/blueprint/start', {})
    const done = await until(s, ['done', 'failed'])
    expect(done.state!.status).toBe('done')
    expect(s.adapter.calls.filter((c) => c.tag === 'blueprint:strategy')).toHaveLength(1)

    // fresh: true starts over from the strategy.
    await s.call('POST', '/api/blueprint/start', { fresh: true })
    await until(s, ['done', 'failed'])
    expect(s.adapter.calls.filter((c) => c.tag === 'blueprint:strategy')).toHaveLength(2)
  })

  it('quota errors pause the draft as interrupted with a human message', async () => {
    const s = await setup({ script: { 'blueprint:strategy': ['quota'] } })
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const b = await until(s, ['interrupted', 'failed', 'done'])
    expect(b.state!.status).toBe('interrupted')
    expect(b.state!.message).toMatch(/usage limit/)
  })

  it('cancel stops a running draft', async () => {
    const s = await setup({ script: { 'blueprint:strategy': ['hang'] } })
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    expect((await s.call('POST', '/api/blueprint/start', {})).status).toBe(409)
    const res = await s.call('POST', '/api/blueprint/cancel', {})
    expect(res.body.state.status).toBe('cancelled')
  })

  it('choosing a different problem marks the old blueprint stale', async () => {
    const s = await setup()
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    await until(s, ['done'])
    await selectProblem(s, 'other')
    const b = await blueprint(s)
    expect(b.stale).toBe(true)
    expect(b.plan).toBeNull()
  })
})
