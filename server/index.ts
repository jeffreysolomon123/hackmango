// hackmate local server. Binds to 127.0.0.1 only (spec §2).

import { createApp } from './app.ts'

const HOST = '127.0.0.1'
const PORT = Number(process.env.HACKMATE_PORT) || 3001
const origins = process.env.HACKMATE_UI_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean)

const { app, project, agents, finder, blueprint, intake } = createApp({ allowedOrigins: origins })
console.log(`Agent: ${agents.adapter.name}${agents.adapter.name === 'mock' ? ' (MOCK_AGENT: canned outputs, no tokens used)' : ''}`)

const restored = await project.restoreLast()
if (restored?.interruptedRuns.length)
  console.log(`Marked ${restored.interruptedRuns.length} unfinished run(s) as interrupted in ${restored.name}.`)

const server = app.listen(PORT, HOST, () => {
  console.log(`hackmate server on http://${HOST}:${PORT}${restored ? ` · project: ${restored.path}` : ''}`)
})

// Ctrl+C: kill agent processes and leave running runs cancelled (resumable), not orphaned.
let stopping = false
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, async () => {
    if (stopping) process.exit(1)
    stopping = true
    await Promise.all([finder.shutdown(), blueprint.shutdown(), intake.shutdown()])
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  })
