// The welcome screen after `npm i -g hackmango`. npm 7+ hides what install scripts
// print, so this writes straight to the terminal (/dev/tty, or CONOUT$ on Windows).
// Global installs in an interactive terminal only: not `npm install` in this repo,
// not npx, not CI. It never fails the install.

import { openSync } from 'node:fs'
import { WriteStream } from 'node:tty'
import { colorMode, welcome } from './banner.ts'

declare const __HACKMANGO_VERSION__: string | undefined
const VERSION = typeof __HACKMANGO_VERSION__ === 'string' ? __HACKMANGO_VERSION__ : 'dev'

function isGlobalInstall(env: NodeJS.ProcessEnv) {
  return env.npm_config_global === 'true' || env.npm_config_location === 'global'
}

export function run(env: NodeJS.ProcessEnv = process.env) {
  if (!isGlobalInstall(env) || env.CI || env.HACKMANGO_QUIET) return
  // Whatever happens, never hold up the install.
  setTimeout(() => process.exit(0), 3000).unref()
  try {
    const fd = openSync(process.platform === 'win32' ? '\\\\.\\CONOUT$' : '/dev/tty', 'w')
    const out = new WriteStream(fd)
    out.on('error', () => {})
    out.end(welcome(VERSION, colorMode({ isTTY: true }, env), out.columns || 80))
  } catch {
    // No terminal to write to (a GUI installer, a container): nothing to show.
  }
}

run()
