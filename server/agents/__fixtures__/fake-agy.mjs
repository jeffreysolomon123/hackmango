// A stand-in for the Antigravity CLI (`agy`), used by other-agents.test.ts. Speaks
// the --output-format stream-json NDJSON format and reads one stream-json user line.
// Behaviour by keyword in the prompt:
//   WRITE  runs write_to_file (the adapter must stop a research call here)
//   QUOTA  exits 3 with a quota message
//   FAIL   an ERROR result
//   (else) a command step, a streamed answer, and a SUCCESS result with usage
const argv = process.argv.slice(2)
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')

if (argv[0] === '--version') {
  console.log('1.5.29')
  process.exit(0)
}
if (argv[0] === 'login' && argv[1] === '--status') process.exit(process.env.FAKE_LOGGED_OUT === '1' ? 1 : 0)

let input = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => (input += d))
process.stdin.on('end', () => {
  const line = JSON.parse(input.trim().split('\n')[0])
  const prompt = line.message.content
  const cid = 'agy-conv-1'
  out({ event: 'init', conversation_id: cid, init: { cwd: process.cwd(), tools: ['run_command', 'write_to_file'], permission_mode: 'request-review' } })
  if (prompt.includes('QUOTA')) {
    console.error('error: Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 31h0m14s.')
    process.exit(3)
  }
  if (prompt.includes('FAIL')) {
    out({ event: 'result', result: { conversation_id: cid, status: 'ERROR', response: '', error: 'something broke', usage: {} } })
    process.exit(1)
  }
  const step = (o) => out({ event: 'step_update', step_update: { conversation_id: cid, ...o } })
  step({ step_index: 0, state: 'DONE', step_type: 'user_input' })
  step({ step_index: 1, state: 'DONE', step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'ls' }, error: { type: 'denied', message: 'needs approval' } } })
  if (prompt.includes('WRITE')) {
    step({ step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'write_to_file', tool_info: { name: 'write_to_file', parameters: { TargetFile: 'x.ts' }, output: 'written' } })
    setTimeout(() => {}, 30_000) // keeps running until killed
    return
  }
  const answer = 'Here.\n```json\n{"ok":true,"args":' + JSON.stringify(argv) + '}\n```'
  step({ step_index: 3, state: 'ACTIVE', step_type: 'agent_response', text_delta: answer.slice(0, 5) })
  step({ step_index: 3, state: 'DONE', step_type: 'agent_response', text_delta: answer.slice(5) })
  out({ event: 'result', result: { conversation_id: cid, status: 'SUCCESS', response: answer, duration_seconds: 1, num_turns: 1, usage: { input_tokens: 278, output_tokens: 40, thinking_tokens: 10, cache_read_tokens: 30214, total_tokens: 318 } } })
})
