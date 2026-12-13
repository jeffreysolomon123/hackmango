// Blueprint through the real HTTP API on the mock agent: Finder run -> select -> draft.

import { mkdir, readFile, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BlueprintPlan, BlueprintStrategy, type BlueprintResponse, type BlueprintStatus } from '../../shared/blueprint/schemas.ts'
import { FinalistsOutput } from '../../shared/finder/schemas.ts'
import { validCreateRun, validInputs } from '../../shared/finder/schemas.fixtures.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { stagesDir } from '../storage/runs.ts'
import { startServer } from '../test-utils.ts'
import type { BlueprintChatResponse } from '../../shared/blueprint/chat.ts'
import { deckResponders } from '../deck/mock.ts'
import { blueprintResponders } from './mock.ts'
import { blueprintSlot } from './service.ts'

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
  return { runId: id, candidateId: f.candidateId }
}

const slotDir = (s: S, p: { runId: string; candidateId: string }) =>
  join(s.root, '.hackmango', 'blueprint', 'problems', blueprintSlot({ runId: p.runId, candidate: { id: p.candidateId } }))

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
    const picked = await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const failed = await until(s, ['done', 'failed'])
    expect(failed.state!.status).toBe('failed')
    expect(failed.state!.steps.strategy.status).toBe('done')
    expect(failed.state!.steps.plan.status).toBe('failed')
    expect(failed.strategy).not.toBeNull()
    await stat(join(slotDir(s, picked), 'plan.raw.txt'))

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

  it('each problem keeps its own blueprint: switching away and back loses nothing', async () => {
    const s = await setup()
    const first = await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const a = await until(s, ['done'])

    // Another problem starts empty, and drafting it does not touch the first one.
    await selectProblem(s, 'other')
    const empty = await blueprint(s)
    expect(empty.state).toBeNull()
    expect(empty.plan).toBeNull()
    await s.call('POST', '/api/blueprint/start', {})
    const b = await until(s, ['done'])
    expect(b.briefPath).not.toBe(a.briefPath)

    // Choosing the first problem again brings its blueprint back as it was, with no new agent calls.
    const calls = s.adapter.calls.length
    expect((await s.call('POST', `/api/finder/runs/${first.runId}/select`, { candidateId: first.candidateId })).status).toBe(200)
    const back = await blueprint(s)
    expect(back.stale).toBe(false)
    expect(back.state!.status).toBe('done')
    expect(back.plan).toEqual(a.plan)
    expect(back.strategy).toEqual(a.strategy)
    expect(back.briefPath).toBe(a.briefPath)
    expect(s.adapter.calls.length).toBe(calls)
  })

  it('moves a blueprint saved in the old single-folder layout into its problem folder', async () => {
    const s = await setup()
    const picked = await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const done = await until(s, ['done'])
    // Put it back where the old layout kept it.
    const legacy = join(s.root, '.hackmango', 'blueprint')
    for (const n of ['state.json', 'strategy.json', 'plan.json', 'BLUEPRINT.md']) await rename(join(slotDir(s, picked), n), join(legacy, n))

    const b = await blueprint(s)
    expect(b.state!.status).toBe('done')
    expect(b.plan).toEqual(done.plan)
    await stat(join(slotDir(s, picked), 'plan.json'))
    await expect(stat(join(legacy, 'plan.json'))).rejects.toThrow()
  })
})

describe('blueprint discuss chat', () => {
  const chat = async (s: S) => (await s.call('GET', '/api/blueprint/chat')).body as BlueprintChatResponse
  const answered = (s: S) => poll(() => chat(s), (c) => c.chat.status !== 'thinking')

  it('is closed until the blueprint is finished', async () => {
    const s = await setup()
    await selectProblem(s)
    expect((await s.call('POST', '/api/blueprint/chat', { message: 'why?' })).status).toBe(409)
  })

  it('answers questions without changing anything, and applies and undoes a requested edit', async () => {
    const s = await setup()
    const picked = await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    const before = await until(s, ['done'])
    const rev0 = before.state!.revision
    expect(rev0).toBe(1)

    // A deck drafted now is current.
    await s.call('POST', '/api/deck/start', {})
    await poll(() => s.call('GET', '/api/deck'), (r) => r.body.state?.status === 'done')
    expect((await s.call('GET', '/api/deck')).body.stale).toBe(false)

    // A question: an answer, no edit.
    expect((await s.call('POST', '/api/blueprint/chat', { message: 'Why does milestone 1 use fake data?' })).status).toBe(202)
    let c = await answered(s)
    expect(c.chat.status).toBe('idle')
    expect(c.chat.messages.at(-1)!.edit).toBeNull()

    // A change: an edit is proposed, and nothing changes until it is applied.
    await s.call('POST', '/api/blueprint/chat', { message: 'Add a leaderboard screen for the judges' })
    c = await answered(s)
    const edit = c.chat.messages.at(-1)!.edit!
    expect(edit.plan).not.toBeNull()
    expect(edit.baseRevision).toBe(rev0)
    expect((await blueprint(s)).plan).toEqual(before.plan)

    const applied = await s.call('POST', '/api/blueprint/chat/apply', { editId: edit.id })
    expect(applied.status).toBe(200)
    const after = await blueprint(s)
    expect(after.state!.revision).toBe(rev0 + 1)
    expect(after.state!.finishedAt).toBe(before.state!.finishedAt) // the build keeps its progress
    expect(after.plan).toEqual(edit.plan)
    const newTask = edit.plan!.milestones.at(-1)!.tasks.at(-1)!
    expect(await readFile(after.briefPath!, 'utf8')).toContain(newTask.title)
    // The deck now knows the blueprint moved on.
    expect((await s.call('GET', '/api/deck')).body.stale).toBe(true)
    // Applying twice is refused.
    expect((await s.call('POST', '/api/blueprint/chat/apply', { editId: edit.id })).status).toBe(409)

    // Undo restores the plan and the brief.
    expect((await s.call('POST', '/api/blueprint/chat/undo', { editId: edit.id })).status).toBe(200)
    const undone = await blueprint(s)
    expect(undone.plan).toEqual(before.plan)
    expect(await readFile(undone.briefPath!, 'utf8')).not.toContain(newTask.title)
    expect(undone.state!.revision).toBe(rev0 + 2)

    // The suggestion was drafted against an older version now, so it cannot be re-applied blindly.
    expect((await s.call('POST', '/api/blueprint/chat/apply', { editId: edit.id })).status).toBe(409)

    // The chat is saved with the blueprint.
    await stat(join(slotDir(s, picked), 'chat.json'))
  })

  it('a redraft makes earlier suggestions out of date', async () => {
    const s = await setup()
    await selectProblem(s)
    await s.call('POST', '/api/blueprint/start', {})
    await until(s, ['done'])
    await s.call('POST', '/api/blueprint/chat', { message: 'Remove the history view' })
    const edit = (await answered(s)).chat.messages.at(-1)!.edit!
    await s.call('POST', '/api/blueprint/start', { fresh: true })
    await until(s, ['done'])
    expect((await s.call('POST', '/api/blueprint/chat/apply', { editId: edit.id })).status).toBe(409)
  })
})
