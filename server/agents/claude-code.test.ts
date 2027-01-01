import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildClaudeArgs, ClaudeCodeAdapter, claudeStatus, parseClaudeLine } from './claude-code.ts'
import { AgentRunner } from './runner.ts'
import { AgentCallError, FORBIDDEN_FLAGS, type AgentEvent } from './types.ts'

const FAKE = join(fileURLToPath(new URL('.', import.meta.url)), '__fixtures__', 'fake-claude.mjs')
const fakeCommand = { command: process.execPath, prefixArgs: [FAKE], shell: false }
const cwd = process.cwd()

async function collect(adapter: ClaudeCodeAdapter, prompt: string, timeoutMs = 10_000, signal = new AbortController().signal) {
  const events: AgentEvent[] = []
  for await (const e of adapter.run({ prompt, cwd, model: 'haiku', allowedTools: ['WebSearch', 'WebFetch', 'Read'], timeoutMs, signal }))
    events.push(e)
  return events
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe('buildClaudeArgs', () => {
  it('uses the verified headless flags and restricts tools', () => {
    const args = buildClaudeArgs({ model: 'sonnet', allowedTools: ['WebSearch', 'WebFetch', 'Read'] })
    expect(args).toEqual([
      '-p', '--output-format', 'stream-json', '--verbose',
      '--model', 'sonnet',
      '--tools', 'WebSearch,WebFetch,Read',
      '--allowedTools', 'WebSearch,WebFetch,Read',
      '--strict-mcp-config',
      '--permission-mode', 'dontAsk',
      '--no-session-persistence',
    ])
    for (const f of FORBIDDEN_FLAGS) expect(args.join(' ')).not.toContain(f)
  })

  it('refuses write and shell tools', () => {
    for (const t of ['Bash', 'Write', 'Edit', 'NotebookEdit', 'Bash(git *)'])
      expect(() => buildClaudeArgs({ allowedTools: ['Read', t] }), t).toThrow(AgentCallError)
  })

  it('refuses model names that could smuggle flags', () => {
    expect(() => buildClaudeArgs({ model: 'sonnet --dangerously-skip-permissions', allowedTools: [] })).toThrow()
  })

  it('no tools at all: --tools "" and no --allowedTools', () => {
    const args = buildClaudeArgs({ allowedTools: [] })
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args).not.toContain('--allowedTools')
  })
})

describe('parseClaudeLine (shapes captured from claude 2.1.326)', () => {
  it('maps init, tool use, tool result, rate limit and result', () => {
    expect(parseClaudeLine('{"type":"system","subtype":"init","session_id":"s1","model":"claude-haiku-5-5","tools":["Read","WebFetch","WebSearch"]}')).toEqual([
      { type: 'init', sessionId: 's1', model: 'claude-haiku-5-5', tools: ['Read', 'WebFetch', 'WebSearch'] },
    ])
    expect(
      parseClaudeLine('{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t","name":"Read","input":{"file_path":"C:\\\\a\\\\b\\\\note.txt"}}]}}'),
    ).toEqual([{ type: 'tool_use', tool: 'Read', summary: 'note.txt' }])
    expect(parseClaudeLine('{"type":"user","message":{"content":[{"type":"tool_result","content":"1\\tpineapple"}]}}')).toEqual([
      { type: 'tool_result', isError: false, summary: '11 chars' },
    ])
    expect(
      parseClaudeLine('{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","resetsAt":5,"rateLimitType":"five_hour","unifiedWindows":{"five_hour":{"utilization":0.67}}}}'),
    ).toEqual([{ type: 'rate_limit', status: 'allowed', utilization: 0.67, resetsAt: 5 }])
    expect(parseClaudeLine('{"type":"result","subtype":"success","is_error":false,"result":"done","session_id":"s1","duration_ms":1783,"total_cost_usd":0.0008}')).toEqual([
      { type: 'result', text: 'done', sessionId: 's1', isError: false, durationMs: 1783, costUsd: 0.0008 },
    ])
  })

  it('ignores thinking blocks, unknown types and non-JSON noise', () => {
    expect(parseClaudeLine('{"type":"system","subtype":"thinking_tokens"}')).toEqual([])
    expect(parseClaudeLine('{"type":"assistant","message":{"content":[{"type":"thinking","thinking":""}]}}')).toEqual([])
    expect(parseClaudeLine('not json')).toEqual([])
  })
})

describe('ClaudeCodeAdapter against a fake CLI', () => {
  const adapter = new ClaudeCodeAdapter({ command: fakeCommand })

  it('sends the prompt on stdin and streams normalized events ending in result', async () => {
    const prompt = 'Find evidence. ' + 'é'.repeat(5000) // large and non-ASCII, still on stdin
    const events = await collect(adapter, prompt)
    expect(events.map((e) => e.type)).toEqual(['init', 'tool_use', 'tool_result', 'text', 'result'])
    expect(events[1]).toEqual({ type: 'tool_use', tool: 'WebSearch', summary: 'flood alert late site:reddit.com' })
    const result = events.at(-1) as Extract<AgentEvent, { type: 'result' }>
    expect(result.sessionId).toBe('fake-session-1')
    expect(result.text).toContain(`PROMPT_BYTES:${Buffer.byteLength(prompt)}`)
    const args = JSON.parse(/ARGS:(.*)/.exec(result.text)![1]) as string[]
    expect(args).toContain('dontAsk')
    expect(args).not.toContain(prompt) // the prompt is never a command-line argument
  })

  it('maps a crash, quota and auth failure to the right error kind', async () => {
    expect((await collect(adapter, 'CRASH')).at(-1)).toMatchObject({ type: 'error', kind: 'crash', message: expect.stringContaining('exploded') })
    expect((await collect(adapter, 'QUOTA')).at(-1)).toMatchObject({ type: 'error', kind: 'quota' })
    expect((await collect(adapter, 'AUTH')).at(-1)).toMatchObject({ type: 'error', kind: 'auth' })
  })

  it('times out and kills the whole process tree, grandchild included', async () => {
    const events = await collect(adapter, 'HANG', 1500)
    expect(events.at(-1)).toMatchObject({ type: 'error', kind: 'timeout' })
    const grandchild = Number(/GRANDCHILD:(\d+)/.exec((events.find((e) => e.type === 'text') as { text: string }).text)![1])
    await new Promise((r) => setTimeout(r, 1500))
    expect(alive(grandchild)).toBe(false)
  })

  it('cancels through the abort signal', async () => {
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 500)
    const started = Date.now()
    const events = await collect(adapter, 'HANG', 30_000, ctrl.signal)
    expect(events.at(-1)).toMatchObject({ type: 'error', kind: 'cancelled' })
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('reports a missing executable as not_installed', async () => {
    const missing = new ClaudeCodeAdapter({ command: { command: 'definitely-not-claude-xyz', prefixArgs: [], shell: false } })
    expect((await collect(missing, 'hi')).at(-1)).toMatchObject({ type: 'error', kind: 'not_installed' })
  })

  it('runs through the runner like any adapter', async () => {
    const runner = new AgentRunner(adapter, 2)
    const r = await runner.call({ prompt: 'ok', cwd, allowedTools: ['WebSearch'], timeoutMs: 10_000, signal: new AbortController().signal })
    expect(r.tools).toEqual(['WebSearch'])
    await expect(
      runner.call({ prompt: 'QUOTA', cwd, allowedTools: [], timeoutMs: 10_000, signal: new AbortController().signal }),
    ).rejects.toMatchObject({ kind: 'quota' })
  })
})

describe('claudeStatus', () => {
  it('reports installed, version and logged in, without account details', async () => {
    const s = await claudeStatus(fakeCommand)
    expect(s).toMatchObject({ name: 'claude-code', installed: true, version: '9.9.9 (Claude Code)', loggedIn: true, message: null })
    expect(JSON.stringify(s)).not.toContain('example.com')
  })

  it('logged out gives a fix-it message', async () => {
    process.env.FAKE_LOGGED_OUT = '1'
    try {
      const s = await claudeStatus(fakeCommand)
      expect(s.loggedIn).toBe(false)
      expect(s.message).toMatch(/not logged in/)
    } finally {
      delete process.env.FAKE_LOGGED_OUT
    }
  })

  it('not installed gives a fix-it message', async () => {
    const s = await claudeStatus({ command: 'definitely-not-claude-xyz', prefixArgs: [], shell: false })
    expect(s).toMatchObject({ installed: false, loggedIn: null })
    expect(s.message).toMatch(/not installed/)
  })
})
