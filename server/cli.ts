// The `hackmango` command: checks the machine, starts the local server with the built
// UI on one port, opens the project folder and the browser. If HackMango is already
// running, it hands that copy the folder instead of starting a second server.
//
//   hackmango [folder] [--port 4747] [--no-open] [--mock]

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, parse, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { statusOf } from './agents/index.ts'
import { colorMode, header } from './banner.ts'
import { REAL_AGENTS, type AgentStatus, type RealAgentName } from './agents/types.ts'
import { defaultConfigDir } from './config.ts'
import { isInside } from './project/paths.ts'
import { terminalToken, TERMINAL_TOKEN_HEADER } from './project/terminal-token.ts'
import { startServer, type Started } from './start.ts'

declare const __HACKMANGO_VERSION__: string | undefined
const VERSION = typeof __HACKMANGO_VERSION__ === 'string' ? __HACKMANGO_VERSION__ : 'dev'
const DEFAULT_PORT = 4747
const PORT_TRIES = 10

const AGENT_LABEL: Record<RealAgentName, string> = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }
const AGENT_INSTALL: Record<RealAgentName, string> = {
  'claude-code': 'npm i -g @anthropic-ai/claude-code   (then run `claude` once to log in)',
  codex: 'npm i -g @openai/codex   (then run `codex` once to log in)',
  antigravity: 'install the Antigravity CLI and log in',
}

// ------------------------------------------------------------------ output

const tty = process.stdout.isTTY && !process.env.NO_COLOR
const paint = (code: string) => (s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s)
const c = { mango: paint('38;5;214'), green: paint('32'), yellow: paint('33'), red: paint('31'), dim: paint('2'), bold: paint('1') }
const ok = (s: string) => console.log(`  ${c.green('✓')} ${s}`)
const warn = (s: string) => console.log(`  ${c.yellow('!')} ${s}`)
const fail = (s: string) => console.error(`  ${c.red('✗')} ${s}`)

const HELP = `
  ${c.mango('HackMango')} ${VERSION}: your hackathon project, from idea to demo.

  Usage
    hackmango [folder]     open a project folder (default: the current folder)

  Options
    --port <n>             port for the local app (default ${DEFAULT_PORT})
    --no-open              do not open the browser
    --mock                 canned agent output, no tokens used
    -v, --version          print the version
    -h, --help             show this help

  Settings live in ~/.hackmango. Project files live in the project folder.
`

// ------------------------------------------------------------------ arguments

type Args = { folder: string | null; port: number; open: boolean; mock: boolean }

function parseArgs(argv: string[]): Args {
  const args: Args = { folder: null, port: DEFAULT_PORT, open: true, mock: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '-h' || a === '--help') {
      console.log(HELP)
      process.exit(0)
    } else if (a === '-v' || a === '--version') {
      console.log(VERSION)
      process.exit(0)
    } else if (a === '--no-open') args.open = false
    else if (a === '--mock') args.mock = true
    else if (a === '--port' || a.startsWith('--port=')) {
      const value = a.includes('=') ? a.split('=')[1] : argv[++i]
      const port = Number(value)
      if (!Number.isInteger(port) || port < 1 || port > 65535) exit(`--port needs a number from 1 to 65535, got "${value ?? ''}".`)
      args.port = port
    } else if (a.startsWith('-')) exit(`Unknown option ${a}. Run hackmango --help.`)
    else if (args.folder === null) args.folder = a
    else exit(`One folder at a time: got "${args.folder}" and "${a}".`)
  }
  return args
}

function exit(message: string): never {
  fail(message)
  process.exit(1)
}

// ------------------------------------------------------------------ folder

/**
 * The folder to open, or null to let the user pick one in the browser. The home folder
 * and the drive root are never projects, nor is the Windows folder, where administrator
 * terminals start. Any other folder is fine, also outside home: the user chose it here.
 */
async function chooseFolder(arg: string | null): Promise<string | null> {
  const home = resolve(homedir())
  const target = resolve(arg ?? process.cwd())
  const same = (a: string, b: string) => isInside(a, b) && isInside(b, a) // ignores case on Windows and macOS
  const isDir = await stat(target).then((s) => s.isDirectory(), () => false)
  if (arg !== null && !isDir) exit(`Folder not found: ${target}`)
  if (!isDir) return null
  const windows = process.platform === 'win32' ? process.env.SystemRoot : undefined
  if (same(target, home) || same(target, parse(target).root) || (windows && isInside(resolve(windows), target))) {
    if (arg !== null) warn(`${target} is not a project folder.`)
    return null
  }
  return target
}

// ------------------------------------------------------------------ another HackMango?

type Health = { app: string; version: string; pid: number }

async function health(port: number): Promise<Health | 'other' | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1200) })
    const body = (await res.json().catch(() => null)) as Health | null
    return body?.app === 'hackmango' ? body : 'other'
  } catch (e) {
    // Refused: nothing there. Anything else (a timeout, a non-HTTP server): something else holds the port.
    const code = (e as { cause?: { code?: string } }).cause?.code
    return code === 'ECONNREFUSED' ? null : 'other'
  }
}

async function handOff(port: number, folder: string | null, open: boolean) {
  const url = `http://127.0.0.1:${port}`
  if (folder) {
    const res = await fetch(`${url}/api/project/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [TERMINAL_TOKEN_HEADER]: await terminalToken(defaultConfigDir()) },
      body: JSON.stringify({ path: folder }),
    }).catch(() => null)
    if (!res?.ok)
      exit(`HackMango is running at ${url} but could not open ${folder}. If it is an older version, stop it (Ctrl+C in its terminal) and run hackmango again.`)
    ok(`Opened ${c.bold(folder)} in the HackMango already running at ${url}`)
  } else ok(`HackMango is already running at ${url}`)
  if (open) openBrowser(url)
  else console.log(`\n  Open ${c.mango(url)}\n`)
}

// ------------------------------------------------------------------ agents

async function checkAgents(started: Started, mock: boolean) {
  const config = await started.config.read()
  started.agents.select(config) // the adapter the saved settings ask for (no-op for the mock)
  if (mock) {
    ok(`Agent: mock ${c.dim('(canned output, no tokens used)')}`)
    return
  }

  const chosen = config.defaultAgent
  const status = await started.agents.status(true)
  if (status.installed && status.loggedIn !== false) {
    ok(`Agent: ${AGENT_LABEL[chosen]}${status.version ? ` ${status.version}` : ''}${status.loggedIn ? c.dim(' (logged in)') : ''}`)
    return
  }

  // The chosen agent is missing or logged out. Is another one ready?
  const others = REAL_AGENTS.filter((a) => a !== chosen)
  const found = (await Promise.all(others.map(async (a) => [a, await statusOf(a).catch(() => null)] as const))).filter(
    (e): e is readonly [RealAgentName, AgentStatus] => !!e[1]?.installed,
  )
  if (!status.installed && found.length === 0) {
    fail('No coding agent found. HackMango works through one you already use:')
    for (const a of REAL_AGENTS) console.error(`      ${AGENT_LABEL[a].padEnd(12)} ${c.dim(AGENT_INSTALL[a])}`)
    console.error(`\n    Or try it without one: ${c.bold('hackmango --mock')}\n`)
    process.exit(1)
  }
  if (!status.installed) warn(`${AGENT_LABEL[chosen]} is not installed.`)
  else warn(status.message ?? `${AGENT_LABEL[chosen]} is not logged in. Run it once in a terminal to log in.`)
  if (found.length) warn(`Found ${found.map(([a]) => AGENT_LABEL[a]).join(' and ')}. Switch agents in Settings.`)
}

// ------------------------------------------------------------------ browser

function openBrowser(url: string) {
  // No shell: the URL is one argument, never parsed.
  const [cmd, args] =
    process.platform === 'win32'
      ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]]
  try {
    const child = spawn(cmd, args as string[], { detached: true, stdio: 'ignore' })
    child.once('error', () => console.log(`  Open ${c.mango(url)} in your browser.`))
    child.unref()
  } catch {
    console.log(`  Open ${c.mango(url)} in your browser.`)
  }
}

// ------------------------------------------------------------------ main

// Agent CLIs on Windows are .cmd shims that only start through a shell, which Node
// flags (DEP0190) on every launch. The arguments are ours, so keep that out of the user's terminal.
process.removeAllListeners('warning')
process.on('warning', (w) => {
  if ((w as Error & { code?: string }).code !== 'DEP0190') console.warn(`  ${c.dim(`${w.name}: ${w.message}`)}`)
})

async function main() {
  const args = parseArgs(process.argv.slice(2))
  console.log(header(VERSION, colorMode(process.stdout), process.stdout.columns || 80))

  const [major] = process.versions.node.split('.').map(Number)
  if (major < 20) exit(`HackMango needs Node 20 or newer. This is Node ${process.versions.node}.`)
  ok(`Node ${process.versions.node}`)

  if (!existsSync(join(UI_DIR, 'index.html'))) exit(`The app is not built (${UI_DIR} is missing). Run npm run build first.`)
  const folder = await chooseFolder(args.folder)

  // Reuse a running HackMango, else take the first free port from --port up.
  let started: Started | null = null
  for (let port = args.port; port < args.port + PORT_TRIES && !started; port++) {
    const found = await health(port)
    if (found && found !== 'other') return handOff(port, folder, args.open)
    if (found === 'other') continue
    const origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`]
    started = await startServer({ port, allowedOrigins: origins, uiDir: UI_DIR, version: VERSION, restoreLast: false }).catch(
      (e: NodeJS.ErrnoException) => {
        if (e.code === 'EADDRINUSE') return null
        throw e
      },
    )
  }
  if (!started) exit(`Ports ${args.port} to ${args.port + PORT_TRIES - 1} are all taken. Try --port <n>.`)

  await checkAgents(started, args.mock)

  if (folder) {
    try {
      const opened = await started.project.open(folder, { fromTerminal: true })
      ok(`Project: ${c.bold(opened.path)}`)
      if (opened.interruptedRuns.length) warn(`Marked ${opened.interruptedRuns.length} unfinished run(s) as interrupted.`)
    } catch (e) {
      warn(`Could not open ${folder}: ${(e as Error).message} Pick a folder in the browser.`)
    }
  } else ok('Project: pick a folder in the browser')

  console.log(`\n  ${c.bold('Open')} ${c.mango(started.url)}${args.open ? c.dim('   (opening your browser)') : ''}`)
  console.log(c.dim('  Press Ctrl+C to stop.\n'))
  if (args.open) openBrowser(started.url)
}

// The built UI: dist/ next to this file's folder, both from dist-server/hackmango.js
// (the published command) and from server/cli.ts (run from source).
const UI_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')

main().catch((e) => {
  fail((e as Error).stack ?? String(e))
  process.exit(1)
})
