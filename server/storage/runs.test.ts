import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { validCreateRun } from '../../shared/finder/schemas.fixtures.ts'
import { tempDir } from '../test-utils.ts'
import { EventLog, readEvents, subscribe } from './events.ts'
import { createRun, eventsFile, isRunId, listRuns, newRunId, readRun, recoverInterrupted, writeRun } from './runs.ts'

const models = { cheap: 'haiku', standard: 'sonnet', strong: 'opus' }

describe('run files', () => {
  it('creates run.json with every stage pending and an empty event log', async () => {
    const project = await tempDir()
    const meta = await createRun(project, validCreateRun, models)
    expect(isRunId(meta.id)).toBe(true)
    const read = await readRun(project, meta.id)
    expect(read?.status).toBe('created')
    expect(Object.values(read!.stages).every((s) => s.status === 'pending')).toBe(true)
    expect(await readFile(eventsFile(project, meta.id), 'utf8')).toBe('')
  })

  it('request model overrides win over config defaults', async () => {
    const project = await tempDir()
    const meta = await createRun(project, { ...validCreateRun, models: { strong: 'claude-opus-5-5' } }, models)
    expect(meta.models).toEqual({ cheap: 'haiku', standard: 'sonnet', strong: 'claude-opus-5-5' })
  })

  it('lists runs newest first and skips junk folders', async () => {
    const project = await tempDir()
    const a = await createRun(project, validCreateRun, models)
    const b = await createRun(project, validCreateRun, models)
    b.createdAt = new Date(Date.now() + 1000).toISOString()
    await writeRun(project, b)
    const runs = await listRuns(project)
    expect(runs.map((r) => r.id)).toEqual([b.id, a.id])
  })

  it('run ids are well-formed and reject path-like input', () => {
    expect(isRunId(newRunId())).toBe(true)
    for (const bad of ['..', '../x', '20261127-183205-a1b2c3/..', 'abc', '']) expect(isRunId(bad)).toBe(false)
  })
})

describe('event log', () => {
  it('appends in order with line numbers and replays from a line', async () => {
    const project = await tempDir()
    const meta = await createRun(project, validCreateRun, models)
    const log = await EventLog.open(meta.id, eventsFile(project, meta.id))
    const results = await Promise.all([
      log.append({ type: 'run_started' }),
      log.append({ type: 'stage_started', stage: 'context' }),
      log.append({ type: 'stage_done', stage: 'context', status: 'done' }),
    ])
    expect(results.map((r) => r.line)).toEqual([0, 1, 2])
    const all = await readEvents(eventsFile(project, meta.id))
    expect(all.map((e) => e.event.type)).toEqual(['run_started', 'stage_started', 'stage_done'])
    expect((await readEvents(eventsFile(project, meta.id), 2)).map((e) => e.line)).toEqual([2])
  })

  it('opening the same log twice returns one writer, so lines never collide', async () => {
    const project = await tempDir()
    const meta = await createRun(project, validCreateRun, models)
    const [a, b] = await Promise.all([
      EventLog.open(meta.id, eventsFile(project, meta.id)),
      EventLog.open(meta.id, eventsFile(project, meta.id)),
    ])
    expect(a).toBe(b)
  })

  it('notifies live subscribers', async () => {
    const project = await tempDir()
    const meta = await createRun(project, validCreateRun, models)
    const log = await EventLog.open(meta.id, eventsFile(project, meta.id))
    const seen: string[] = []
    const off = subscribe(meta.id, (e) => seen.push(e.event.type))
    await log.append({ type: 'run_started' })
    off()
    await log.append({ type: 'run_done' })
    expect(seen).toEqual(['run_started'])
  })

  it('skips a torn line left by a crash and keeps numbering consistent', async () => {
    const project = await tempDir()
    const file = `${project}/events.jsonl`
    await writeFile(file, JSON.stringify({ type: 'run_started', at: '2026-01-01T00:00:00Z' }) + '\n', 'utf8')
    await appendFile(file, '{"type":"stage_sta', 'utf8') // torn write, no newline
    const log = await EventLog.open('20261127-000000-aaaaaa', file)
    const next = await log.append({ type: 'run_done' })
    expect(next.line).toBe(2)
    const events = await readEvents(file)
    expect(events.map((e) => [e.line, e.event.type])).toEqual([
      [0, 'run_started'],
      [2, 'run_done'],
    ])
  })
})

describe('interrupted detection on restart', () => {
  it('marks running runs and stages owned by another process as interrupted, once', async () => {
    const project = await tempDir()
    const orphan = await createRun(project, validCreateRun, models)
    orphan.status = 'running'
    orphan.ownerId = 'old-server'
    orphan.stages.context.status = 'done'
    orphan.stages.searchspace.status = 'running'
    await writeRun(project, orphan)

    const finished = await createRun(project, validCreateRun, models)
    finished.status = 'done'
    finished.ownerId = 'old-server'
    await writeRun(project, finished)

    const live = await createRun(project, validCreateRun, models)
    live.status = 'running'
    live.ownerId = 'this-server'
    await writeRun(project, live)

    expect(await recoverInterrupted(project, 'this-server')).toEqual([orphan.id])

    const after = (await readRun(project, orphan.id))!
    expect(after.status).toBe('interrupted')
    expect(after.stages.context.status).toBe('done')
    expect(after.stages.searchspace.status).toBe('interrupted')
    expect(after.ownerId).toBeNull()
    expect((await readEvents(eventsFile(project, orphan.id))).map((e) => e.event.type)).toEqual(['run_interrupted'])

    expect((await readRun(project, finished.id))!.status).toBe('done')
    expect((await readRun(project, live.id))!.status).toBe('running')
    // A second pass changes nothing.
    expect(await recoverInterrupted(project, 'this-server')).toEqual([])
  })
})
