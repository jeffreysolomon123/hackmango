// A stand-in for the `claude` CLI, used by claude-code.test.ts. It speaks the same
// stream-json format. Behaviour is chosen by a keyword in the prompt (stdin):
//   HANG   never answers, and starts a grandchild that also never exits
//   CRASH  writes to stderr and exits 1
//   QUOTA  emits a rejected rate_limit_event, then an error result
//   AUTH   prints a "not logged in" error and exits 1
//   (else) streams a tool call and a result containing a json block
import { spawn } from 'node:child_process'

const argv = process.argv.slice(2)
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')

if (argv[0] === '--version') {
  console.log('9.9.9 (Claude Code)')
  process.exit(0)
}
if (argv[0] === 'auth' && argv[1] === 'status') {
  const loggedIn = process.env.FAKE_LOGGED_OUT !== '1'
  console.log(JSON.stringify({ loggedIn, authMethod: 'claude.ai', email: 'someone@example.com' }))
  process.exit(loggedIn ? 0 : 1)
}

let prompt = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => (prompt += d))
process.stdin.on('end', () => {
  const sid = 'fake-session-1'
  const toolsArg = argv[argv.indexOf('--tools') + 1] ?? ''
  out({ type: 'system', subtype: 'init', session_id: sid, model: argv[argv.indexOf('--model') + 1], tools: toolsArg ? toolsArg.split(',') : [] })

  if (prompt.includes('HANG')) {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    out({ type: 'assistant', message: { content: [{ type: 'text', text: `GRANDCHILD:${child.pid}` }] } })
    setInterval(() => {}, 1000)
    return
  }
  if (prompt.includes('CRASH')) {
    process.stderr.write('Error: something exploded\n')
    process.exit(1)
  }
  if (prompt.includes('QUOTA')) {
    out({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1795795800, rateLimitType: 'five_hour', unifiedWindows: { five_hour: { utilization: 1 } } } })
    out({ type: 'result', subtype: 'error', is_error: true, result: 'Usage limit reached', session_id: sid, duration_ms: 5 })
    process.exit(1)
  }
  if (prompt.includes('AUTH')) {
    process.stderr.write('Not logged in. Please run /login\n')
    process.exit(1)
  }

  out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'WebSearch', input: { query: 'flood alert late\nsite:reddit.com' } }] } })
  out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: 'x'.repeat(1234) }] } })
  const text = `ARGS:${JSON.stringify(argv)}\nPROMPT_BYTES:${Buffer.byteLength(prompt)}\n\`\`\`json\n{"ok": true}\n\`\`\``
  out({ type: 'assistant', message: { content: [{ type: 'text', text }] } })
  out({ type: 'result', subtype: 'success', is_error: false, result: text, session_id: sid, duration_ms: 42, total_cost_usd: 0.001 })
})
