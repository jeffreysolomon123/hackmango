// Build through the real HTTP API on the mock agent: Finder run -> select -> blueprint -> build.

import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BlueprintResponse } from '../../shared/blueprint/schemas.ts'
import type { BuildResponse, BuildStatus } from '../../shared/build/schemas.ts'
import { FinalistsOutput } from '../../shared/finder/schemas.ts'
import { validCreateRun, validInputs } from '../../shared/finder/schemas.fixtures.ts'
import { buildClaudeArgs, parseClaudeLine } from '../agents/claude-code.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { AgentCallError, BUILD_TOOLS, FORBIDDEN_FLAGS } from '../agents/types.ts'
import { blueprintResponders } from '../blueprint/mock.ts'
import { mockResponders } from '../finder/mock-responders.ts'
import { stagesDir } from '../storage/runs.ts'
import { startServer } from '../test-utils.ts'
import { buildResponders } from './mock.ts'

async function setup(mock: MockOptions = {}) {
  const adapter = new MockAdapter({ delayMs: [0, 0], responders: { ...mockResponders, ...blueprintResponders, ...buildResponders }, ...mock })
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

/** A chosen problem with a finished blueprint. */
async function withBlueprint(s: S) {
  const created = await s.call('POST', '/api/finder/runs', { ...validCreateRun, mode: 'open', depth: 'quick', inputs: { ...validInputs, hackathonUrl: null, hackathonText: null } })
  const id = created.body.runId as string
  await s.call('POST', `/api/finder/runs/${id}/start`, {})
  await poll(() => s.call('GET', `/api/finder/runs/${id}`), (r) => ['done', 'failed', 'interrupted'].includes(r.body.run.status))
  const fin = FinalistsOutput.parse(JSON.parse(await readFile(join(stagesDir(s.root, id), '08-finalists.json'), 'utf8')))
  await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: fin.finalists.find((x) => x.recommended)!.candidateId })
  await s.call('POST', '/api/blueprint/start', {})
  const bp = await poll(async () => (await s.call('GET', '/api/blueprint')).body as BlueprintResponse, (b) => b.state?.status === 'done')
  return bp.plan!.milestones.flatMap((m) => m.tasks)
}

const build = async (s: S, query = '') => (await s.call('GET', `/api/build${query}`)).body as BuildResponse
const until = (s: S, statuses: BuildStatus[]) => poll(() => build(s), (b) => !!b.state && statuses.includes(b.state.status))

describe('build agent access', () => {
  it('build access allows write and shell tools, still without any bypass flag', () => {
    const args = buildClaudeArgs({ model: 'sonnet', allowedTools: [...BUILD_TOOLS], access: 'build' })
    expect(args[args.indexOf('--tools') + 1]).toBe('Read,Write,Edit,Glob,Grep,Bash,WebSearch,WebFetch')
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk')
    for (const f of FORBIDDEN_FLAGS) expect(args.join(' ')).not.toContain(f)
  })

  it('research calls still refuse them, and build refuses anything off its list', () => {
    expect(() => buildClaudeArgs({ allowedTools: ['Bash'] })).toThrow(AgentCallError)
    expect(() => buildClaudeArgs({ allowedTools: ['Bash(rm *)'], access: 'build' })).toThrow(AgentCallError)
    expect(() => buildClaudeArgs({ allowedTools: ['NotebookEdit'], access: 'build' })).toThrow(AgentCallError)
  })

  it('detail mode keeps the tool input and the result text (shapes from claude 2.1.326)', () => {
    const names = new Map<string, string>()
    expect(parseClaudeLine('{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"echo ok"}}]}}', names, true)).toEqual([
      { type: 'tool_use', tool: 'Bash', summary: '', id: 't1', input: { command: 'echo ok' } },
    ])
    expect(parseClaudeLine('{"type":"user","message":{"content":[{"tool_use_id":"t1","type":"tool_result","content":"ok","is_error":false}]}}', names, true)).toEqual([
      { type: 'tool_result', isError: false, summary: '2 chars', id: 't1', text: 'ok' },
    ])
  })
})

describe('build', () => {
  it('needs a finished blueprint', async () => {
    const s = await setup()
    expect((await build(s)).state).toBeNull()
    expect((await s.call('POST', '/api/build/start', {})).status).toBe(409)
  })

  it('runs every task in order and logs what the agent said, ran and wrote', async () => {
    const s = await setup()
    const tasks = await withBlueprint(s)
    expect((await s.call('POST', '/api/build/start', {})).body.state.status).toBe('running')
    const b = await until(s, ['done', 'failed', 'paused'])
    expect(b.state!.status).toBe('done')
    expect(tasks.every((t) => b.state!.tasks[t.id].status === 'done')).toBe(true)
    expect(b.state!.tasks[tasks[0].id].checks.map((c) => c.text)).toEqual(tasks[0].acceptance)

    // One call per task, in plan order, with the coding tools and the task in the prompt.
    const calls = s.adapter.calls.filter((c) => c.tag.startsWith('build:'))
    expect(calls.map((c) => c.tag)).toEqual(tasks.map((t) => `build:${t.id}`))
    expect(calls[0].allowedTools).toEqual([...BUILD_TOOLS])
    expect(calls[0].prompt).toContain(tasks[0].detail)
    expect(calls[1].prompt).toContain(`${tasks[0].id} ${tasks[0].title}:`) // earlier work is passed on

    const types = b.events.map((e) => e.type)
    expect(types.filter((t) => t === 'task_start')).toHaveLength(tasks.length)
    expect(types.filter((t) => t === 'task_end')).toHaveLength(tasks.length)
    const bash = b.events.find((e) => e.type === 'tool' && e.tool === 'Bash')
    expect(bash).toMatchObject({ target: `npm test -- ${tasks[0].id}` })
    expect(b.events.find((e) => e.type === 'tool_done' && e.output.includes('passed'))).toBeTruthy()
    expect(b.events.find((e) => e.type === 'file')).toMatchObject({ path: `mock-build/${tasks[0].id}.ts`, created: true })
    // The closing report block is shown as checks, not as chat text.
    expect(b.events.some((e) => e.type === 'say' && e.text.includes('```json'))).toBe(false)

    // The cursor returns only what is new; a stale run id replays from the start.
    expect((await build(s, `?after=${b.next}&run=${b.state!.runId}`)).events).toHaveLength(0)
    expect((await build(s, `?after=${b.next}&run=other`)).events).toHaveLength(b.next)
    expect((await s.call('POST', '/api/build/start', {})).status).toBe(409)
  })

  it('a crashed task fails the build; resuming retries that task and keeps the finished ones', async () => {
    const s = await setup({ script: { build: ['ok', 'crash'] } })
    const tasks = await withBlueprint(s)
    await s.call('POST', '/api/build/start', {})
    const failed = await until(s, ['done', 'failed', 'paused'])
    expect(failed.state!.status).toBe('failed')
    expect(failed.state!.tasks[tasks[0].id].status).toBe('done')
    expect(failed.state!.tasks[tasks[1].id].status).toBe('failed')
    expect(failed.state!.message).toMatch(/Resume/)

    await s.call('POST', '/api/build/start', {})
    const done = await until(s, ['done'])
    expect(done.state!.runId).toBe(failed.state!.runId)
    const tags = s.adapter.calls.filter((c) => c.tag.startsWith('build:')).map((c) => c.tag)
    expect(tags.filter((t) => t === `build:${tasks[0].id}`)).toHaveLength(1)
    expect(tags.filter((t) => t === `build:${tasks[1].id}`)).toHaveLength(2)
  })

  it('a usage limit pauses instead of failing', async () => {
    const s = await setup({ script: { build: ['quota'] } })
    const tasks = await withBlueprint(s)
    await s.call('POST', '/api/build/start', {})
    const b = await until(s, ['done', 'failed', 'paused'])
    expect(b.state!.status).toBe('paused')
    expect(b.state!.message).toMatch(/usage limit/i)
    expect(b.state!.tasks[tasks[0].id].status).toBe('pending')
  })

  it('pause stops the agent mid-task; notes reach the tasks that follow', async () => {
    const s = await setup({ script: { build: ['hang'] } })
    const tasks = await withBlueprint(s)
    expect((await s.call('POST', '/api/build/note', { text: 'too early' })).status).toBe(409)
    await s.call('POST', '/api/build/start', {})
    await poll(() => build(s), (b) => b.state?.tasks[tasks[0].id]?.status === 'running')
    expect((await s.call('POST', '/api/build/note', { text: 'Use pnpm, not npm.' })).status).toBe(200)

    const paused = await s.call('POST', '/api/build/pause', {})
    expect(paused.body.state.status).toBe('paused')
    expect(paused.body.state.tasks[tasks[0].id].status).toBe('pending')

    await s.call('POST', '/api/build/start', {})
    const done = await until(s, ['done'])
    expect(done.events.some((e) => e.type === 'note' && e.text === 'Use pnpm, not npm.')).toBe(true)
    const retry = s.adapter.calls.filter((c) => c.tag === `build:${tasks[0].id}`).at(-1)!
    expect(retry.prompt).toContain('Use pnpm, not npm.')
  })
})
