// Mock answer for a build task (MOCK_AGENT=1): reports every "done when" line of the
// task in the prompt as passed. The tool calls come from fixtures/build.json; the mock
// writes nothing to disk.

import type { MockResponder } from '../agents/mock.ts'
import type { BuildReport } from '../../shared/build/schemas.ts'

const build: MockResponder = ({ prompt, part }) => {
  const block = /<done_when>\s*([\s\S]*?)\s*<\/done_when>/.exec(prompt)?.[1] ?? ''
  const checks = block
    .split('\n')
    .map((l) => l.replace(/^- /, '').trim())
    .filter(Boolean)
    .map((text) => ({ text, pass: true, note: 'mock agent: not actually checked' }))
  const report: BuildReport = { status: 'done', summary: `${part} is in place (mock agent: nothing was written).`, checks }
  return report
}

export const buildResponders: Record<string, MockResponder> = { build }
