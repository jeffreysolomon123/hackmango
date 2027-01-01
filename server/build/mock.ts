// Mock answer for a build task (MOCK_AGENT=1): reports every "done when" line of the
// task in the prompt as passed. The tool calls come from fixtures/build.json; the mock
// writes nothing to disk.

import type { MockResponder } from '../agents/mock.ts'
import type { AskReply, BuildReport } from '../../shared/build/schemas.ts'

const build: MockResponder = ({ prompt, part }) => {
  const block = /<done_when>\s*([\s\S]*?)\s*<\/done_when>/.exec(prompt)?.[1] ?? ''
  const checks = block
    .split('\n')
    .map((l) => l.replace(/^- /, '').trim())
    .filter(Boolean)
    .map((text) => ({ text, pass: true, note: 'mock agent: not actually checked' }))
  const report: BuildReport = {
    status: 'done',
    summary: `${part} is in place (mock agent: nothing was written).`,
    userSummary: `Step ${part} works from start to finish (mock agent).`,
    // A tiny real server, so the review's "Start the app" can be tried without tokens.
    tryIt: {
      command: `node -e "require('http').createServer((q,s)=>s.end('Mock app: ${part}')).listen(4790)"`,
      url: 'http://localhost:4790/',
      steps: ['Open the page: it names the last step that was built.'],
    },
    checks,
  }
  return report
}

const chat: MockResponder = ({ prompt }) => {
  const message = /<message>\s*([\s\S]*?)\s*<\/message>/.exec(prompt)?.[1] ?? ''
  const change = message.endsWith('?') ? null : message
  const reply: AskReply = { reply: change ? 'I will do that (mock agent).' : `You asked: "${message}" (mock agent).`, change }
  return reply
}

export const buildResponders: Record<string, MockResponder> = { build, 'build-chat': chat }
