// "Try it": runs the project's own start command (reported by the coding agent, shown to
// the user, and only started when they press the button) so they can use what is built so
// far. One app per project; it is stopped before the agent works again, so ports are free.

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import type { Preview, TryIt } from '../../shared/build/schemas.ts'

const START_TIMEOUT_MS = 90_000
const MAX_OUTPUT_CHARS = 3_000

type Running = { child: ChildProcess; view: Preview; exited: Promise<void> }

/** Any HTTP answer counts: even an error page means the app is up. */
async function answers(url: string) {
  try {
    await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2_000) })
    return true
  } catch {
    return false
  }
}

/** The shell started more processes (npm, node): stop all of them, not only the shell. */
function killTree(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null) return
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {})
  else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      /* already gone */
    }
  }
}

export class PreviewRunner {
  private readonly apps = new Map<string, Running>()

  get(root: string): Preview | null {
    return this.apps.get(root)?.view ?? null
  }

  async start(root: string, tryIt: TryIt & { command: string; url: string }): Promise<Preview> {
    await this.stop(root)
    const child = spawn(tryIt.command, { cwd: root, shell: true, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
    const view: Preview = { status: 'starting', url: tryIt.url, output: '' }
    const collect = (b: Buffer) => {
      view.output = (view.output + b.toString('utf8')).slice(-MAX_OUTPUT_CHARS)
    }
    child.stdout?.on('data', collect)
    child.stderr?.on('data', collect)
    const exited = new Promise<void>((done) => {
      child.once('error', (e) => {
        view.status = 'failed'
        view.output += e.message
        done()
      })
      child.once('exit', () => {
        view.status = 'failed'
        done()
      })
    })
    this.apps.set(root, { child, view, exited })
    void this.waitUntilUp(child, view)
    return view
  }

  private async waitUntilUp(child: ChildProcess, view: Preview) {
    const until = Date.now() + START_TIMEOUT_MS
    while (view.status === 'starting') {
      await new Promise((r) => setTimeout(r, 700))
      const up = await answers(view.url)
      if (view.status !== 'starting') return
      if (up) view.status = 'ready'
      else if (Date.now() > until) {
        view.output += `\nNothing answered at ${view.url} after ${START_TIMEOUT_MS / 1000} seconds.`
        view.status = 'failed'
        killTree(child)
      }
    }
  }

  async stop(root: string) {
    const app = this.apps.get(root)
    if (!app) return
    this.apps.delete(root)
    killTree(app.child)
    await Promise.race([app.exited, new Promise((r) => setTimeout(r, 2_500))])
  }

  async shutdown() {
    await Promise.all([...this.apps.keys()].map((r) => this.stop(r)))
  }
}
