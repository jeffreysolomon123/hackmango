// Codex and Antigravity adapters, against fake CLIs that speak their documented formats.

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { antigravityStatus, AntigravityAdapter, buildAgyArgs, parseAgyLine, newAgyRun } from './antigravity.ts'
import { buildCodexArgs, CodexAdapter, codexStatus, codexUsage } from './codex.ts'
import { mapModel } from './resolve.ts'
import { AgentRunner } from './runner.ts'
import { FORBIDDEN_FLAGS, type AgentAdapter, type AgentEvent, type AgentRunOptions } from './types.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const fake = (name: string) => ({ command: process.execPath, prefixArgs: [join(here, '__fixtures__', name)], shell: false })
const cwd = process.cwd()

async function collect(adapter: AgentAdapter, prompt: string, extra: Partial<AgentRunOptions> = {}) {
  const events: AgentEvent[] = []
  for await (const e of adapter.run({ prompt, cwd, model: 'opus', allowedTools: ['WebSearch', 'WebFetch', 'Read'], timeoutMs: 10_000, signal: new AbortController().signal, ...extra }))
    events.push(e)
  return events
}

const noForbidden = (args: string[]) => {
  for (const f of FORBIDDEN_FLAGS) expect(args.join(' ')).not.toContain(f)
}

describe('mapModel', () => {
  const tiers = { cheap: 'mini', standard: 'mid', strong: 'big' }
  it('maps Claude tier names to the agent tiers, and empty to the CLI default', () => {
    expect(mapModel('haiku', tiers)).toBe('mini')
    expect(mapModel('sonnet', tiers)).toBe('mid')
    expect(mapModel('claude-opus-5-5', tiers)).toBe('big')
    expect(mapModel('gpt-x', tiers)).toBe('gpt-x')
    expect(mapModel('opus', { cheap: '', standard: '', strong: '' })).toBeNull()
  })
  it('rejects unsafe names', () => {
    expect(() => mapModel('a b', tiers)).toThrow()
    expect(() => mapModel('opus', { ...tiers, strong: 'x&y' })).toThrow()
  })
})

describe('buildCodexArgs', () => {
  it('research: read-only sandbox, web search only when given web tools, prompt on stdin', () => {
    const a = buildCodexArgs({ model: 'opus', allowedTools: ['WebSearch'] }, { cheap: '', standard: '', strong: 'big' })
    expect(a.slice(0, 5)).toEqual(['exec', '--json', '--skip-git-repo-check', '--sandbox', 'read-only'])
    expect(a).toContain('web_search=live')
    expect(a).toEqual(expect.arrayContaining(['--model', 'big']))
    expect(a.at(-1)).toBe('-')
    expect(buildCodexArgs({ allowedTools: [] })).toContain('web_search=disabled')
    expect(buildCodexArgs({ allowedTools: [] })).not.toContain('--model')
    noForbidden(a)
  })
  it('build: workspace-write with network, never a bypass flag', () => {
    const a = buildCodexArgs({ allowedTools: ['Read', 'Write', 'Bash'], access: 'build' })
    expect(a).toEqual(expect.arrayContaining(['--sandbox', 'workspace-write', 'sandbox_workspace_write.network_access=true']))
    noForbidden(a)
  })
  it('refuses unsafe tools for research', () => {
    expect(() => buildCodexArgs({ allowedTools: ['Bash'] })).toThrow()
  })
})

describe('CodexAdapter against a fake CLI', () => {
  const adapter = new CodexAdapter({ command: fake('fake-codex.mjs') })

  it('streams tools and text, and returns usage with cached tokens split out', async () => {
    const events = await collect(adapter, 'hello')
    expect(events[0]).toMatchObject({ type: 'init', sessionId: 'codex-thread-1' })
    const tools = events.filter((e) => e.type === 'tool_use').map((e) => (e as { tool: string }).tool)
    expect(tools).toEqual(['WebSearch', 'Bash', 'Write', 'Edit'])
    const result = events.at(-1) as Extract<AgentEvent, { type: 'result' }>
    expect(result).toMatchObject({ type: 'result', sessionId: 'codex-thread-1', isError: false })
    expect(result.text).toContain('"ok":true')
    expect(result.usage).toEqual({ input: 400, cacheRead: 600, cacheWrite: 0, output: 50 })
  })

  it('adds ids, inputs and outputs for Build', async () => {
    const events = await collect(adapter, 'hello', { access: 'build', allowedTools: ['Read', 'Write', 'Edit', 'Bash'] })
    expect(events.find((e) => e.type === 'tool_use' && e.tool === 'Bash')).toMatchObject({ id: 'item_2', input: { command: 'npm test' } })
    expect(events.find((e) => e.type === 'tool_result' && e.id === 'item_2')).toMatchObject({ isError: false, text: 'ok\n' })
    expect(events.find((e) => e.type === 'tool_use' && e.tool === 'Write')).toMatchObject({ input: { file_path: 'src/a.ts' } })
  })

  it('maps a usage limit to quota', async () => {
    expect((await collect(adapter, 'QUOTA')).at(-1)).toMatchObject({ type: 'error', kind: 'quota' })
  })

  it('reports usage to the runner, tagged with the agent', async () => {
    const runner = new AgentRunner(adapter, 1)
    const seen: string[] = []
    runner.onUsage((tag, u, agent) => seen.push(`${agent}:${tag}:${u.input + u.cacheRead + u.output}`))
    await runner.call({ prompt: 'x', cwd, allowedTools: [], timeoutMs: 10_000, signal: new AbortController().signal, tag: 'deck' })
    expect(seen).toEqual(['codex:deck:1050'])
  })

  it('reports a missing executable as not_installed', async () => {
    const missing = new CodexAdapter({ command: { command: 'definitely-not-codex-xyz', prefixArgs: [], shell: false } })
    expect((await collect(missing, 'hi')).at(-1)).toMatchObject({ type: 'error', kind: 'not_installed' })
  })

  it('codexUsage ignores empty usage', () => {
    expect(codexUsage({})).toBeNull()
  })
})

describe('codexStatus', () => {
  it('installed and logged in', async () => {
    expect(await codexStatus(fake('fake-codex.mjs'))).toMatchObject({ name: 'codex', installed: true, version: 'codex-cli 9.9.9', loggedIn: true, authMethod: 'chatgpt', message: null })
  })
  it('logged out', async () => {
    process.env.FAKE_LOGGED_OUT = '1'
    try {
      const s = await codexStatus(fake('fake-codex.mjs'))
      expect(s.loggedIn).toBe(false)
      expect(s.message).toMatch(/codex login/)
    } finally {
      delete process.env.FAKE_LOGGED_OUT
    }
  })
  it('not installed', async () => {
    expect(await codexStatus({ command: 'definitely-not-codex-xyz', prefixArgs: [], shell: false })).toMatchObject({ installed: false })
  })
})

describe('buildAgyArgs', () => {
  it('research: stream-json both ways, plan mode, sandbox', () => {
    const a = buildAgyArgs({ model: 'haiku', allowedTools: ['WebSearch'] }, { cheap: 'gemini-x-low', standard: '', strong: '' })
    expect(a).toEqual(expect.arrayContaining(['--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan', '--sandbox']))
    expect(a).toEqual(expect.arrayContaining(['--model', 'gemini-x-low']))
    expect(a).not.toContain('-p')
    noForbidden(a)
  })
  it('build: auto mode, never skip-permissions', () => {
    const a = buildAgyArgs({ allowedTools: ['Write', 'Bash'], access: 'build' })
    expect(a).toEqual(expect.arrayContaining(['--mode', 'auto']))
    noForbidden(a)
  })
})

describe('AntigravityAdapter against a fake CLI', () => {
  const adapter = new AntigravityAdapter({ command: fake('fake-agy.mjs') })

  it('sends the prompt on stdin, streams text, and returns usage', async () => {
    const events = await collect(adapter, 'hello')
    expect(events[0]).toMatchObject({ type: 'init', sessionId: 'agy-conv-1' })
    // the denied command shows up but does not stop a research call
    expect(events.find((e) => e.type === 'tool_use')).toMatchObject({ tool: 'Bash' })
    expect(events.filter((e) => e.type === 'text')).toHaveLength(1)
    const result = events.at(-1) as Extract<AgentEvent, { type: 'result' }>
    expect(result).toMatchObject({ type: 'result', isError: false })
    expect(result.text).toContain('"ok":true')
    expect(result.usage).toEqual({ input: 278, output: 40, cacheRead: 30214, cacheWrite: 0 })
  })

  it('stops a research call that writes a file', async () => {
    const started = Date.now()
    const events = await collect(adapter, 'WRITE')
    expect(events.at(-1)).toMatchObject({ type: 'error', kind: 'other', message: expect.stringContaining('write_to_file') })
    expect(Date.now() - started).toBeLessThan(8000)
  })

  it('lets Build write, with ids and inputs', () => {
    const run = newAgyRun()
    const line = JSON.stringify({ event: 'step_update', step_update: { step_index: 4, state: 'DONE', step_type: 'tool', tool_name: 'write_to_file', tool_info: { parameters: { TargetFile: 'src/x.ts' }, output: 'ok' } } })
    expect(parseAgyLine(line, run, 'build')).toEqual([
      { type: 'tool_use', tool: 'Write', summary: 'x.ts', id: 'agy-4', input: { file_path: 'src/x.ts' } },
      { type: 'tool_result', isError: false, summary: '2 chars', id: 'agy-4', text: 'ok' },
    ])
    expect(run.violation).toBeNull()
  })

  it('maps exit code 3 to quota and an ERROR result to a failure', async () => {
    expect((await collect(adapter, 'QUOTA')).at(-1)).toMatchObject({ type: 'error', kind: 'quota' })
    expect((await collect(adapter, 'FAIL')).at(-1)).toMatchObject({ type: 'error', message: expect.stringContaining('something broke') })
  })
})

describe('antigravityStatus', () => {
  it('installed and signed in', async () => {
    expect(await antigravityStatus(fake('fake-agy.mjs'))).toMatchObject({ name: 'antigravity', installed: true, version: '1.5.29', loggedIn: true })
  })
  it('signed out', async () => {
    process.env.FAKE_LOGGED_OUT = '1'
    try {
      expect(await antigravityStatus(fake('fake-agy.mjs'))).toMatchObject({ loggedIn: false, message: expect.stringContaining('agy login') })
    } finally {
      delete process.env.FAKE_LOGGED_OUT
    }
  })
})
