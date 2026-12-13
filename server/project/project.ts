// The currently open project folder. The server owns this; the client asks for it.
// Projects must be directories inside the user's home folder (spec §7).

import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ConfigStore } from '../config.ts'
import { migrateProjectDir, recoverInterrupted } from '../storage/runs.ts'
import { isInside, PathError, resolveInside } from './paths.ts'

export type ProjectInfo = { path: string; name: string }

export class ProjectState {
  private current: ProjectInfo | null = null
  private readonly config: ConfigStore
  /** The folder browser and project picker are confined to this root. */
  readonly homeDir: string
  /** Identifies this server process; runs it owns are "live". */
  readonly ownerId: string

  constructor(config: ConfigStore, homeDir: string, ownerId: string) {
    this.config = config
    this.homeDir = homeDir
    this.ownerId = ownerId
  }

  get(): ProjectInfo | null {
    return this.current
  }

  /** Validates and opens a folder, then marks orphaned runs in it as interrupted. */
  async open(input: string): Promise<ProjectInfo & { interruptedRuns: string[] }> {
    const path = await resolveInside(this.homeDir, input)
    let isDir = false
    try {
      isDir = (await stat(path)).isDirectory()
    } catch {
      /* missing */
    }
    if (!isDir) throw new PathError(`Not a folder: ${path}`)
    try {
      await migrateProjectDir(path)
    } catch (e) {
      console.warn(`Could not rename ${path}/.hackmate to .hackmango: ${(e as Error).message}`)
    }
    this.current = { path, name: basename(path) }
    await this.config.rememberProject(path)
    const interruptedRuns = await recoverInterrupted(path, this.ownerId)
    return { ...this.current, interruptedRuns }
  }

  /** On server start: reopen the last project if it is still valid. */
  async restoreLast() {
    const { lastProject } = await this.config.read()
    if (!lastProject) return null
    try {
      return await this.open(lastProject)
    } catch {
      return null
    }
  }
}

export type DirListing = {
  path: string
  parent: string | null // null at the home root
  entries: { name: string; path: string }[]
}

/** Directories only, inside home. Hidden folders and unreadable entries are skipped. */
export async function listDirectories(homeDir: string, input?: string): Promise<DirListing> {
  const realHome = await realpath(homeDir)
  const path = await resolveInside(realHome, input && input.trim() ? input : realHome)
  const dirents = await readdir(path, { withFileTypes: true })
  const entries = dirents
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !d.name.startsWith('$'))
    .map((d) => ({ name: d.name, path: join(path, d.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  const up = dirname(path)
  return { path, parent: path !== realHome && isInside(realHome, up) ? up : null, entries }
}
