// A stand-in for the `codex` CLI, used by other-agents.test.ts. Speaks the
// `codex exec --json` JSONL format. Behaviour by keyword in the prompt (stdin):
//   QUOTA  a failed turn with a usage-limit message, exit 1
//   (else) a web search, a command, a file change, a message, and usage
const argv = process.argv.slice(2)
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')

if (argv[0] === '--version') {
  console.log('codex-cli 9.9.9')
  process.exit(0)
}
if (argv[0] === 'login' && argv[1] === 'status') {
  if (process.env.FAKE_LOGGED_OUT === '1') {
    console.error('Not logged in')
    process.exit(1)
  }
  console.error('Logged in using ChatGPT')
  process.exit(0)
}

let prompt = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => (prompt += d))
process.stdin.on('end', () => {
  out({ type: 'thread.started', thread_id: 'codex-thread-1' })
  out({ type: 'turn.started' })
  if (prompt.includes('QUOTA')) {
    out({ type: 'error', message: "You've hit your usage limit. Try again later." })
    out({ type: 'turn.failed', error: { message: "You've hit your usage limit. Try again later." } })
    process.exit(1)
  }
  out({ type: 'item.completed', item: { id: 'item_0', type: 'reasoning', text: 'thinking' } })
  out({ type: 'item.started', item: { id: 'item_1', type: 'web_search', query: 'flood alerts' } })
  out({ type: 'item.completed', item: { id: 'item_1', type: 'web_search', query: 'flood alerts' } })
  out({ type: 'item.started', item: { id: 'item_2', type: 'command_execution', command: 'npm test', aggregated_output: '', exit_code: null, status: 'in_progress' } })
  out({ type: 'item.completed', item: { id: 'item_2', type: 'command_execution', command: 'npm test', aggregated_output: 'ok\n', exit_code: 0, status: 'completed' } })
  out({ type: 'item.completed', item: { id: 'item_3', type: 'file_change', changes: [{ path: 'src/a.ts', kind: 'add' }, { path: 'src/b.ts', kind: 'update' }], status: 'completed' } })
  out({ type: 'item.completed', item: { id: 'item_4', type: 'agent_message', text: 'Done.\n```json\n{"ok":true,"args":' + JSON.stringify(argv) + '}\n```' } })
  out({ type: 'turn.completed', usage: { input_tokens: 1000, cached_input_tokens: 600, output_tokens: 50 } })
})
