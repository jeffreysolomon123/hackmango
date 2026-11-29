// Path safety (spec §2): every client-supplied path is resolved inside an allowed
// root. Rejects "..", absolute paths elsewhere, and symlinks/junctions that escape.

import { realpath } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

export class PathError extends Error {
  readonly code = 'forbidden'
}

const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin'
const norm = (p: string) => (caseInsensitive ? p.toLowerCase() : p)

/** True if `child` is `root` or inside it. Both must be absolute and normalized. */
export function isInside(root: string, child: string) {
  const rel = relative(norm(root), norm(child))
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel))
}

/** realpath of the nearest existing ancestor, with the not-yet-existing tail re-attached. */
async function realpathOfExistingPrefix(p: string): Promise<string> {
  let current = p
  const tail: string[] = []
  for (;;) {
    try {
      const real = await realpath(current)
      return tail.length ? resolve(real, ...tail.reverse()) : real
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw e
      const parent = dirname(current)
      if (parent === current) return p
      tail.push(current.slice(parent.length).replace(/^[\\/]+/, ''))
      current = parent
    }
  }
}

/**
 * Resolves a client-supplied path (relative to `root`, or absolute) and guarantees the
 * result stays inside `root`, also after following symlinks. Throws PathError otherwise.
 */
export async function resolveInside(root: string, input: string): Promise<string> {
  if (typeof input !== 'string' || input.includes('\0')) throw new PathError('Invalid path.')
  const realRoot = await realpath(root)
  const candidate = resolve(realRoot, input)
  if (!isInside(realRoot, candidate)) throw new PathError('Path is outside the allowed folder.')
  const real = await realpathOfExistingPrefix(candidate)
  if (!isInside(realRoot, real)) throw new PathError('Path escapes the allowed folder through a link.')
  return real
}
