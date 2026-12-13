// The original chat bridge, moved here unchanged from server/index.ts.
// Used by the Chat page and /classic. Its error shape ({ error: string }) is kept
// as-is because both clients read it; the Finder API uses the new shape.
//
// Note: "full" access runs Claude Code with bypassPermissions. This is a deliberate,
// user-approved exception for Chat only; Finder agents never get it.

import { Router } from 'express'
import { spawn } from 'node:child_process'
import { readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { withGuide } from '../chat-context.js'

type Agent = 'claude' | 'codex' | 'antigravity'
const isAgent = (a: unknown): a is Agent => a === 'claude' || a === 'codex' || a === 'antigravity'
/** The executable of each agent. */
const CLI: Record<Agent, string> = { claude: 'claude', codex: 'codex', antigravity: 'agy' }

// read: look only · edit: read + write files · full: also run terminal commands (npm, git, …)
type Access = 'read' | 'edit' | 'full'
const toAccess = (a: unknown): Access => (a === 'edit' || a === 'full' ? a : 'read')
const CLAUDE_MODE: Record<Access, string> = { read: 'default', edit: 'acceptEdits', full: 'bypassPermissions' }
const CODEX_SANDBOX: Record<Access, string> = { read: 'read-only', edit: 'workspace-write', full: 'danger-full-access' }
// Antigravity has no per-call tool list: plan mode in its sandbox to look, accept-edits to
// write files, auto to also run commands. Its skip-permissions flag is never used.
const AGY_MODE: Record<Access, string[]> = { read: ['--mode', 'plan', '--sandbox'], edit: ['--mode', 'accept-edits'], full: ['--mode', 'auto'] }

// Only these model ids are passed to the CLI (it runs through a shell on Windows).
const CLAUDE_MODELS = ['claude-fable-5-2', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']

// Run a CLI, optionally piping text to stdin. The user's prompt always goes
// through stdin, never as an argument, so no shell quoting issues.
function run(cmd: string, args: string[], opts: { input?: string; cwd?: string; shell?: boolean } = {}): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, shell: opts.shell ?? process.platform === 'win32' })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', reject)
    child.on('close', (code) =>
      code === 0 ? resolvePromise(out.trim()) : reject(new Error(err.trim() || `${cmd} exited with code ${code}`)),
    )
    child.stdin.end(opts.input ?? '')
  })
}

async function isDirectory(path: string) {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

// Opens the operating system's native folder picker and returns the chosen path ('' if cancelled).
export async function pickFolder(): Promise<string> {
  if (process.platform === 'win32') {
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$owner = New-Object System.Windows.Forms.Form -Property @{TopMost=$true}',
      '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$d.Description = "Choose a project folder for the agent"',
      'if ($d.ShowDialog($owner) -eq "OK") { $d.SelectedPath }',
    ].join('; ')
    return run('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { shell: false })
  }
  if (process.platform === 'darwin') {
    try {
      const out = await run('osascript', ['-e', 'POSIX path of (choose folder with prompt "Choose a project folder")'], { shell: false })
      return out.replace(/\/$/, '')
    } catch {
      return '' // user cancelled
    }
  }
  try {
    return await run('zenity', ['--file-selection', '--directory'], { shell: false })
  } catch {
    return ''
  }
}

async function askClaude(message: string, cwd: string, access: Access, sessionId?: string, model?: string) {
  const args = ['-p', '--output-format', 'json', '--permission-mode', CLAUDE_MODE[access]]
  if (sessionId) args.push('--resume', sessionId)
  if (model && CLAUDE_MODELS.includes(model)) args.push('--model', model)
  // The guide goes in front of the first message (stdin, never an argument: Windows runs
  // this through a shell); a resumed session already has it.
  const raw = await run('claude', args, { input: sessionId ? message : withGuide(message), cwd })
  const json = JSON.parse(raw)
  // Tools Claude tried to use but wasn't allowed to, e.g. "Bash: npm install".
  const blocked = ((json.permission_denials ?? []) as { tool_name: string; tool_input?: Record<string, unknown> }[]).map(
    (d) => {
      const detail = d.tool_input?.command ?? d.tool_input?.file_path ?? ''
      return detail ? `${d.tool_name}: ${String(detail).slice(0, 120)}` : d.tool_name
    },
  )
  return { reply: String(json.result ?? ''), sessionId: json.session_id as string, blocked }
}

async function askCodex(message: string, cwd: string, access: Access) {
  const outFile = join(tmpdir(), `codex-reply-${Date.now()}.txt`)
  await run('codex', ['exec', '--skip-git-repo-check', '--sandbox', CODEX_SANDBOX[access], '--output-last-message', outFile, '-'], {
    // Codex keeps no session here, so every message carries the guide.
    input: withGuide(message),
    cwd,
  })
  const reply = (await readFile(outFile, 'utf8')).trim()
  await rm(outFile, { force: true })
  return { reply }
}

async function askAntigravity(message: string, cwd: string, access: Access, sessionId?: string) {
  const args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands', ...AGY_MODE[access]]
  if (sessionId && /^[\w-]+$/.test(sessionId)) args.push('--conversation', sessionId)
  // The prompt goes on stdin as one stream-json line; closing stdin ends the session after the turn.
  const raw = await run('agy', args, { input: JSON.stringify({ event: 'user', message: { content: message } }) + '\n', cwd })
  let result: Record<string, unknown> | null = null
  let conversation: string | undefined
  for (const line of raw.split('\n')) {
    try {
      const j = JSON.parse(line)
      if (j.event === 'init' && typeof j.conversation_id === 'string') conversation = j.conversation_id
      if (j.event === 'result') result = j.result ?? null
    } catch {
      /* not a JSON line */
    }
  }
  if (!result) throw new Error('Antigravity ended without an answer.')
  if (result.status !== 'SUCCESS') throw new Error(String(result.error ?? `Antigravity ended with status ${String(result.status)}.`))
  return { reply: String(result.response ?? ''), sessionId: (result.conversation_id as string) || conversation }
}

export function chatRoutes() {
  const r = Router()

  r.post('/api/connect', async (req, res) => {
    const { agent } = req.body ?? {}
    if (!isAgent(agent)) return res.status(400).json({ error: 'Unknown agent' })
    try {
      const version = await run(CLI[agent], ['--version'])
      res.json({ ok: true, version })
    } catch {
      res.status(500).json({ error: `Could not find the "${agent}" CLI. Is it installed and on your PATH?` })
    }
  })

  r.post('/api/pick-folder', async (_req, res) => {
    try {
      res.json({ path: await pickFolder() })
    } catch (e) {
      res.status(500).json({ error: `Could not open the folder picker: ${(e as Error).message}` })
    }
  })

  r.post('/api/check-folder', async (req, res) => {
    const { path } = req.body ?? {}
    if (typeof path !== 'string' || !path.trim()) return res.status(400).json({ error: 'No folder given' })
    const full = resolve(path.trim())
    if (!(await isDirectory(full))) return res.status(400).json({ error: `Folder not found: ${full}` })
    res.json({ path: full })
  })

  r.post('/api/chat', async (req, res) => {
    const { agent, message, sessionId, model, folder } = req.body ?? {}
    const access = toAccess(req.body?.access)
    if (!isAgent(agent) || typeof message !== 'string' || !message.trim() || typeof folder !== 'string') {
      return res.status(400).json({ error: 'Bad request' })
    }
    if (!(await isDirectory(folder))) return res.status(400).json({ error: `Folder not found: ${folder}` })
    try {
      res.json(
        agent === 'claude'
          ? await askClaude(message, folder, access, sessionId, model)
          : agent === 'antigravity'
            ? await askAntigravity(message, folder, access, sessionId)
            : await askCodex(message, folder, access),
      )
    } catch (e) {
      res.status(500).json({ error: (e as Error).message })
    }
  })

  return r
}
