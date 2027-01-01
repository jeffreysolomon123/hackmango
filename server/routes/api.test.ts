import { mkdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validCreateRun } from '../../shared/finder/schemas.fixtures.ts'
import { terminalToken, TERMINAL_TOKEN_HEADER } from '../project/terminal-token.ts'
import { EventLog } from '../storage/events.ts'
import { eventsFile } from '../storage/runs.ts'
import { readSse, startServer, tempDir } from '../test-utils.ts'

async function withProject() {
  const s = await startServer()
  const projectPath = join(s.home, 'hackathons', 'floodline')
  await mkdir(projectPath, { recursive: true })
  const opened = await s.call('POST', '/api/project/open', { path: projectPath })
  expect(opened.status).toBe(200)
  return { ...s, projectPath: opened.body.project.path as string }
}

describe('project API', () => {
  it('starts with no project and opens a folder inside home', async () => {
    const s = await startServer()
    expect((await s.call('GET', '/api/project')).body).toEqual({ project: null, recentProjects: [] })
    await mkdir(join(s.home, 'p'))
    const res = await s.call('POST', '/api/project/open', { path: join(s.home, 'p') })
    expect(res.body.project).toMatchObject({ name: 'p', interruptedRuns: [] })
    const after = (await s.call('GET', '/api/project')).body
    expect(after.project.name).toBe('p')
    expect(after.recentProjects.map((r: { path: string }) => r.path)).toEqual([after.project.path])
    expect((await s.call('GET', '/api/project/selected')).body).toEqual({ selected: null })
  })

  it('refuses folders outside home, missing folders and empty input with the error shape', async () => {
    const s = await startServer()
    const elsewhere = await tempDir('hackmate-outside-')
    const outside = await s.call('POST', '/api/project/open', { path: elsewhere })
    expect(outside.status).toBe(403)
    expect(outside.body).toEqual({ error: { code: 'forbidden', message: expect.any(String) } })
    expect((await s.call('POST', '/api/project/open', { path: join(s.home, 'nope') })).status).toBe(403)
    const empty = await s.call('POST', '/api/project/open', { path: '' })
    expect(empty.status).toBe(400)
    expect(empty.body.error.code).toBe('validation')
  })

  it('opens a folder outside home for the terminal only, and then from recent projects', async () => {
    const s = await startServer()
    const elsewhere = await realpath(await tempDir('hackmango-outside-'))
    const open = (path: string, token?: string) =>
      s.call('POST', '/api/project/open', { path }, token === undefined ? {} : { [TERMINAL_TOKEN_HEADER]: token })
    expect((await open(elsewhere, 'guess')).status).toBe(403) // no token file yet
    const token = await terminalToken(s.config.dir)
    expect((await open(elsewhere, 'guess')).status).toBe(403)
    expect((await open(elsewhere)).status).toBe(403)

    const opened = await open(elsewhere, token)
    expect(opened.status).toBe(200)
    expect(opened.body.project.path).toBe(elsewhere)
    expect((await open(join(elsewhere, 'nope'), token)).status).toBe(403)

    expect((await open(elsewhere)).status).toBe(200) // now a recent project
    await mkdir(join(elsewhere, 'sub'))
    expect((await open(join(elsewhere, 'sub'))).status).toBe(403) // but not what is inside it
  })

  it('lists directories only, inside home, and refuses to leave it', async () => {
    const s = await startServer()
    await mkdir(join(s.home, 'b-dir'))
    await mkdir(join(s.home, 'a-dir', 'nested'), { recursive: true })
    await mkdir(join(s.home, '.hidden'))
    const root = await s.call('GET', '/api/fs/list')
    expect(root.body.entries.map((e: { name: string }) => e.name)).toEqual(['a-dir', 'b-dir'])
    expect(root.body.parent).toBeNull()
    const nested = await s.call('GET', `/api/fs/list?path=${encodeURIComponent(join(s.home, 'a-dir'))}`)
    expect(nested.body.entries.map((e: { name: string }) => e.name)).toEqual(['nested'])
    expect(nested.body.parent).toBeTruthy()
    expect((await s.call('GET', `/api/fs/list?path=${encodeURIComponent(join(s.home, '..'))}`)).status).toBe(403)
    // Inside home but missing: 404, not 403.
    expect((await s.call('GET', `/api/fs/list?path=${encodeURIComponent(join(s.home, 'missing'))}`)).status).toBe(404)
  })
})

describe('finder runs API', () => {
  it('needs an open project', async () => {
    const s = await startServer()
    const res = await s.call('POST', '/api/finder/runs', validCreateRun)
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('no_project')
  })

  it('creates a run with a plan, lists it and reads it back', async () => {
    const s = await withProject()
    const created = await s.call('POST', '/api/finder/runs', validCreateRun)
    expect(created.status).toBe(201)
    expect(created.body.plan.totalCalls).toBe(30)
    const id = created.body.runId
    expect((await s.call('GET', '/api/finder/runs')).body.runs.map((r: { id: string }) => r.id)).toEqual([id])
    const got = await s.call('GET', `/api/finder/runs/${id}`)
    expect(got.body.run.status).toBe('created')
    expect(got.body.outputs).toEqual({})
  })

  it('validates the request with the consistent error shape', async () => {
    const s = await withProject()
    const res = await s.call('POST', '/api/finder/runs', { ...validCreateRun, mode: 'list' })
    expect(res.status).toBe(400)
    expect(res.body.error).toMatchObject({ code: 'validation', message: expect.stringMatching(/List mode/) })
  })

  it('404s unknown and path-like run ids', async () => {
    const s = await withProject()
    expect((await s.call('GET', '/api/finder/runs/20261127-000000-abcdef')).status).toBe(404)
    expect((await s.call('GET', '/api/finder/runs/..%2F..%2Fsecret')).status).toBe(404)
  })

  it('run operations refuse the wrong state with 409 conflict', async () => {
    const s = await withProject()
    const id = (await s.call('POST', '/api/finder/runs', validCreateRun)).body.runId
    for (const op of ['resume', 'confirm-context', 'chat', 'chat/retry', 'select']) {
      const body = op === 'chat' ? { message: 'Can we make it more local?' } : op === 'select' ? { candidateId: 'C-A-01' } : op === 'confirm-context' ? { hackathonContext: (await import('../../shared/finder/schemas.fixtures.ts')).validContext } : {}
      const res = await s.call('POST', `/api/finder/runs/${id}/${op}`, body)
      expect(res.status, op).toBe(409)
      expect(res.body.error.code).toBe('conflict')
    }
  })
})

describe('SSE replay', () => {
  it('replays from a given line, then streams live events without gaps or duplicates', async () => {
    const s = await withProject()
    const id = (await s.call('POST', '/api/finder/runs', validCreateRun)).body.runId
    const log = await EventLog.open(id, eventsFile(s.projectPath, id))
    await log.append({ type: 'run_started' })
    await log.append({ type: 'stage_started', stage: 'context' })
    await log.append({ type: 'stage_done', stage: 'context', status: 'done' })

    const sse = await readSse(`${s.base}/api/finder/runs/${id}/events?from=1`, 4)
    expect(sse.status).toBe(200)
    expect(sse.contentType).toMatch(/text\/event-stream/)
    await sse.opened
    await new Promise((r) => setTimeout(r, 100)) // let the replay flush
    await log.append({ type: 'gate_waiting', gate: 'context' })
    await log.append({ type: 'run_done' })

    const events = await sse.done
    expect(events.map((e) => e.id)).toEqual([1, 2, 3, 4])
    expect(events.map((e) => e.data.type)).toEqual(['stage_started', 'stage_done', 'gate_waiting', 'run_done'])
  })

  it('resumes after Last-Event-ID when no ?from is given', async () => {
    const s = await withProject()
    const id = (await s.call('POST', '/api/finder/runs', validCreateRun)).body.runId
    const log = await EventLog.open(id, eventsFile(s.projectPath, id))
    for (let i = 0; i < 3; i++) await log.append({ type: 'stage_progress', stage: 'lenses', done: i, total: 3, label: `l${i}` })
    const sse = await readSse(`${s.base}/api/finder/runs/${id}/events`, 1, { headers: { 'Last-Event-ID': '1' } })
    expect((await sse.done).map((e) => e.id)).toEqual([2])
  })
})

describe('local-only guards', () => {
  it('refuses foreign origins and allows the UI origin with CORS headers', async () => {
    const s = await startServer()
    const evil = await s.call('POST', '/api/project/open', { path: s.home }, { Origin: 'https://evil.example' })
    expect(evil.status).toBe(403)
    const res = await fetch(`${s.base}/api/project`, { headers: { Origin: 'http://localhost:5173' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    const pre = await fetch(`${s.base}/api/finder/runs`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
    })
    expect(pre.status).toBe(204)
  })

  it('refuses a non-local Host header (DNS rebinding)', async () => {
    const s = await startServer()
    const { request } = await import('node:http')
    const url = new URL(s.base)
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: url.hostname, port: url.port, path: '/api/project', headers: { Host: 'attacker.example' } }, (res) => {
        res.resume()
        resolve(res.statusCode ?? 0)
      })
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })

  it('unknown /api routes use the error shape', async () => {
    const s = await startServer()
    const res = await s.call('GET', '/api/nope')
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('not_found')
  })
})

describe('agent API', () => {
  it('saves the picked agent, keeps an injected adapter, and reports tokens for the picked agent', async () => {
    const s = await startServer()
    expect((await s.call('GET', '/api/agent')).body.agent).toBe('claude-code')
    const picked = await s.call('POST', '/api/agent/select', { agent: 'antigravity' })
    expect(picked.status).toBe(200)
    expect(picked.body.agent).toBe('antigravity')
    expect(picked.body.status.name).toBe('mock') // the injected test adapter stays in charge
    expect((await s.call('GET', '/api/agent')).body.agent).toBe('antigravity')
    const tokens = (await s.call('GET', '/api/tokens')).body
    expect(tokens).toMatchObject({ agent: 'antigravity', mock: true, rates: {} })
  })

  it('rejects an unknown agent', async () => {
    const s = await startServer()
    expect((await s.call('POST', '/api/agent/select', { agent: 'gpt' })).status).toBe(400)
  })
})
