// Proves that a request comes from the `hackmango` command, not from a web page. The
// command may open any folder the user started it in; the browser API is confined to the
// home folder. The token is a file only this user can read, in ~/.hackmango.

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const TERMINAL_TOKEN_HEADER = 'x-hackmango-terminal'

const fileIn = (configDir: string) => join(configDir, 'terminal-token')
const read = (configDir: string) =>
  readFile(fileIn(configDir), 'utf8').then(
    (s) => s.trim() || null,
    () => null,
  )

/** The command's side: the token, created on first use. */
export async function terminalToken(configDir: string): Promise<string> {
  const existing = await read(configDir)
  if (existing) return existing
  const token = randomBytes(32).toString('hex')
  await mkdir(configDir, { recursive: true })
  await writeFile(fileIn(configDir), token, { mode: 0o600 })
  return token
}

/** The server's side: does this header value match the token on disk? */
export async function isTerminalToken(configDir: string, given: string | undefined): Promise<boolean> {
  if (!given) return false
  const token = await read(configDir)
  if (!token) return false
  const a = Buffer.from(given)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}
