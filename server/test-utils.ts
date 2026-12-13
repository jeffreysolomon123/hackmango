// Helpers shared by server tests.

import { mkdtemp, rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { MockAdapter } from './agents/mock.ts'
import { createApp, type AppOptions } from './app.ts'
import { mockResponders } from './finder/mock-responders.ts'
import { mockVerify } from './finder/verify.ts'

const cleanups: (() => Promise<unknown>)[] = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!()
})

/** A fresh temp directory, removed after the test. */
export async function tempDir(prefix = 'hackmango-test-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  cleanups.push(() => rm(dir, { recursive: true, force: true }))
  return dir
}

/**
 * Starts the real app on 127.0.0.1 with a random port and an isolated home + config.
 * The agent defaults to the mock (zero delays) and URL checks run offline:
 * tests must never start the real Claude Code CLI.
 */
export async function startServer(opts: AppOptions = {}) {
  const home = opts.homeDir ?? (await tempDir('hackmango-home-'))
  const configDir = opts.configDir ?? join(home, '.hackmango-config')
  // Never open a real file manager from a test: record what would have been shown.
  const revealed: string[] = []
  const built = createApp({
    ...opts,
    homeDir: home,
    configDir,
    agent: { adapter: new MockAdapter({ delayMs: [0, 0], responders: mockResponders }), ...opts.agent },
    verify: opts.verify ?? mockVerify,
    reveal:
      opts.reveal ??
      (async (file) => {
        revealed.push(file)
      }),
  })
  const server = built.app.listen(0, '127.0.0.1')
  await new Promise<void>((r) => server.once('listening', () => r()))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  cleanups.push(async () => {
    await Promise.all([built.finder.shutdown(), built.blueprint.shutdown(), built.blueprintChat.shutdown(), built.build.shutdown(), built.deck.shutdown(), built.deckChat.shutdown(), built.intake.shutdown()]) // stop runs before their temp folders are deleted
    await new Promise<void>((r) => {
      server.closeAllConnections()
      server.close(() => r())
    })
  })
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  return { ...built, base, home, call, revealed }
}

/** Reads SSE frames from a streaming response until `count` events arrive (or timeout). */
export async function readSse(url: string, count: number, opts: { headers?: Record<string, string>; timeoutMs?: number } = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 5000)
  const res = await fetch(url, { headers: opts.headers, signal: ctrl.signal })
  const events: { id: number; data: { type: string } & Record<string, unknown> }[] = []
  const reader = res.body!.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  const onOpen: { resolve?: () => void } = {}
  const opened = new Promise<void>((r) => (onOpen.resolve = r))
  const done = (async () => {
    try {
      onOpen.resolve!()
      while (events.length < count) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        let idx
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          const id = /^id: (\d+)$/m.exec(frame)
          const data = /^data: (.*)$/m.exec(frame)
          if (id && data) events.push({ id: Number(id[1]), data: JSON.parse(data[1]) })
        }
      }
    } finally {
      clearTimeout(timer)
      ctrl.abort()
    }
    return events
  })().catch(() => events)
  return { status: res.status, contentType: res.headers.get('content-type'), opened, done }
}
