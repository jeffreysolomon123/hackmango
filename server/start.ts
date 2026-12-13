// Starts the HackMango server: the dev entry (server/index.ts) and the `hackmango`
// command (server/cli.ts) both go through here. Binds to 127.0.0.1 only (spec §2).

import type { Server } from 'node:http'
import { createApp, type AppOptions } from './app.ts'

export const HOST = '127.0.0.1'

export type StartOptions = Pick<AppOptions, 'allowedOrigins' | 'uiDir' | 'version'> & {
  port: number
  /** Reopen the last project from ~/.hackmango/config.json. */
  restoreLast?: boolean
}

export type Started = Awaited<ReturnType<typeof startServer>>

export async function startServer(opts: StartOptions) {
  const services = createApp({ allowedOrigins: opts.allowedOrigins, uiDir: opts.uiDir, version: opts.version })
  const { app, project, finder, finderChat, blueprint, blueprintChat, build, deck, deckChat, intake } = services

  // Listen first: if the port is taken the caller can try another before anything is restored.
  const server = await new Promise<Server>((resolve, reject) => {
    const s = app.listen(opts.port, HOST)
    s.once('listening', () => resolve(s))
    s.once('error', reject)
  })

  const restored = opts.restoreLast ? await project.restoreLast() : null

  // Ctrl+C: kill agent processes and leave running runs cancelled (resumable), not orphaned.
  let stopping = false
  const shutdown = async () => {
    if (stopping) process.exit(1)
    stopping = true
    await Promise.all([finder, finderChat, blueprint, blueprintChat, build, deck, deckChat, intake].map((s) => s.shutdown()))
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  }
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void shutdown())

  return { ...services, server, restored, url: `http://${HOST}:${opts.port}` }
}
