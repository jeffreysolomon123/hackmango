// GET /api/project, POST /api/project/open, GET /api/project/selected, GET /api/fs/list (spec §7).

import { Router } from 'express'
import { join } from 'node:path'
import { OpenProjectRequest, SelectedProblem } from '../../shared/finder/schemas.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'
import { listDirectories, type ProjectState } from '../project/project.ts'
import { isTerminalToken, TERMINAL_TOKEN_HEADER } from '../project/terminal-token.ts'
import { readJsonIfValid } from '../storage/atomic.ts'
import { hackmangoDir } from '../storage/runs.ts'

export function projectRoutes(project: ProjectState, config: ConfigStore) {
  const r = Router()

  r.get('/api/project', async (_req, res) => {
    const { recentProjects } = await config.read()
    res.json({ project: project.get(), recentProjects })
  })

  r.post('/api/project/open', async (req, res) => {
    const { path } = OpenProjectRequest.parse(req.body)
    // The `hackmango` command may hand over a folder outside home; a web page may not.
    const fromTerminal = await isTerminalToken(config.dir, req.get(TERMINAL_TOKEN_HEADER))
    res.json({ project: await project.open(path, { fromTerminal }) })
  })

  // Not in the spec's list: the Blueprint stub and the sidebar read the handoff back.
  r.get('/api/project/selected', async (_req, res) => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    res.json({ selected: await readJsonIfValid(join(hackmangoDir(p.path), 'selected-problem.json'), SelectedProblem) })
  })

  // Server-side folder browser for the picker: directories only, inside home.
  r.get('/api/fs/list', async (req, res) => {
    const path = typeof req.query.path === 'string' ? req.query.path : undefined
    try {
      res.json(await listDirectories(project.homeDir, path))
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (code === 'ENOENT' || code === 'ENOTDIR') throw new HttpError(404, 'not_found', 'Folder not found.')
      if (code === 'EACCES' || code === 'EPERM') throw new HttpError(403, 'forbidden', 'No permission to read that folder.')
      throw e
    }
  })

  return r
}
