// Shows a file in the system file manager (Explorer, Finder, or the Linux default),
// with the file selected where the OS supports it. Only ever called with a path the
// server built itself, never one from a request.

import { spawn } from 'node:child_process'
import { dirname } from 'node:path'

export type Reveal = (file: string) => Promise<void>

export function commandFor(file: string, platform: NodeJS.Platform = process.platform): { cmd: string; args: string[] } {
  // Explorer parses its own command line; quotes keep spaces in the path (Windows paths cannot contain ").
  if (platform === 'win32') return { cmd: 'explorer.exe', args: [`/select,"${file}"`] }
  if (platform === 'darwin') return { cmd: 'open', args: ['-R', file] }
  return { cmd: 'xdg-open', args: [dirname(file)] }
}

export const revealInFileManager: Reveal = (file) =>
  new Promise((resolve, reject) => {
    const { cmd, args } = commandFor(file)
    // No shell: the path is one argument, never parsed. Explorer exits 1 even on success, so the exit code is ignored.
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: process.platform === 'win32' })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
