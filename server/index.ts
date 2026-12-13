// Dev entry (`npm run dev`): the API on 127.0.0.1:3001 behind Vite's UI on 5173.
// Users start HackMango with the `hackmango` command instead (server/cli.ts).

import { startServer } from './start.ts'

const PORT = Number(process.env.HACKMANGO_PORT ?? process.env.HACKMATE_PORT) || 3001
const origins = (process.env.HACKMANGO_UI_ORIGINS ?? process.env.HACKMATE_UI_ORIGINS)
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const { agents, restored, url } = await startServer({ port: PORT, allowedOrigins: origins, restoreLast: true })
console.log(`Agent: ${agents.adapter.name}${agents.adapter.name === 'mock' ? ' (MOCK_AGENT: canned outputs, no tokens used)' : ''}`)
if (restored?.interruptedRuns.length)
  console.log(`Marked ${restored.interruptedRuns.length} unfinished run(s) as interrupted in ${restored.name}.`)
console.log(`hackmango server on ${url}${restored ? ` · project: ${restored.path}` : ''}`)
