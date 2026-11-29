// Spawning agent CLIs: prompt on stdin (never on the command line), stdout read
// line by line, and timeout/cancel that kill the whole process tree.

import { spawn, type ChildProcess } from 'node:child_process'

export type ProcLine = { kind: 'line'; line: string }
export type ProcExit = { kind: 'exit'; code: number | null; stderr: string; reason: 'timeout' | 'cancelled' | 'spawn_error' | null; error?: string }

/** Kills a process and everything it started. Windows has no process groups, so use taskkill /T. */
export function killTree(child: ChildProcess) {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => {})
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM') // negative pid = the whole group (spawned detached)
    } catch {
      /* already gone */
    }
    setTimeout(() => {
      try {
        process.kill(-child.pid!, 'SIGKILL')
      } catch {
        /* already gone */
      }
    }, 2000).unref()
  }
}

/**
 * Runs a command and yields its stdout lines, then one final `exit` item.
 * The child gets its own process group (POSIX) so killTree reaches grandchildren.
 */
export async function* streamProcess(
  command: string,
  args: string[],
  opts: { cwd: string; input: string; timeoutMs: number; signal: AbortSignal; shell?: boolean; env?: NodeJS.ProcessEnv },
): AsyncGenerator<ProcLine | ProcExit> {
  const queue: (ProcLine | ProcExit)[] = []
  let wake: (() => void) | null = null
  const push = (item: ProcLine | ProcExit) => {
    queue.push(item)
    wake?.()
    wake = null
  }

  let reason: ProcExit['reason'] = null
  let stderr = ''
  let partial = ''
  let finished = false

  const child = spawn(command, args, {
    cwd: opts.cwd,
    env: opts.env ?? process.env,
    shell: opts.shell ?? false,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const stop = (why: 'timeout' | 'cancelled') => {
    if (finished || reason) return
    reason = why
    killTree(child)
  }
  const timer = setTimeout(() => stop('timeout'), opts.timeoutMs)
  const onAbort = () => stop('cancelled')
  if (opts.signal.aborted) onAbort()
  else opts.signal.addEventListener('abort', onAbort, { once: true })

  child.stdout!.setEncoding('utf8')
  child.stdout!.on('data', (chunk: string) => {
    partial += chunk
    let i
    while ((i = partial.indexOf('\n')) >= 0) {
      const line = partial.slice(0, i).replace(/\r$/, '')
      partial = partial.slice(i + 1)
      if (line.trim()) push({ kind: 'line', line })
    }
  })
  child.stderr!.setEncoding('utf8')
  child.stderr!.on('data', (chunk: string) => {
    if (stderr.length < 20_000) stderr += chunk
  })
  child.on('error', (err) => {
    if (finished) return
    finished = true
    push({ kind: 'exit', code: null, stderr, reason: 'spawn_error', error: err.message })
  })
  child.on('close', (code) => {
    if (finished) return
    finished = true
    if (partial.trim()) push({ kind: 'line', line: partial.replace(/\r$/, '') })
    push({ kind: 'exit', code, stderr, reason })
  })
  child.stdin!.on('error', () => {}) // the child may exit before reading all input
  child.stdin!.end(opts.input)

  try {
    for (;;) {
      if (!queue.length) await new Promise<void>((r) => (wake = r))
      const item = queue.shift()!
      yield item
      if (item.kind === 'exit') return
    }
  } finally {
    clearTimeout(timer)
    opts.signal.removeEventListener('abort', onAbort)
    if (!finished) killTree(child) // consumer stopped early
  }
}
