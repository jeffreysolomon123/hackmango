// Blueprint API: GET /api/blueprint (state + saved outputs), POST start / cancel,
// POST reveal (shows BLUEPRINT.md in the system file manager).
// The page polls GET while a draft runs; the planner is two calls, so no SSE.

import { Router } from 'express'
import { z } from 'zod'
import type { BlueprintService } from '../blueprint/service.ts'
import { HttpError } from '../http.ts'
import type { Reveal } from '../os/reveal.ts'
import type { ProjectState } from '../project/project.ts'

const StartRequest = z.object({ fresh: z.boolean().default(false) })

export function blueprintRoutes(project: ProjectState, blueprint: BlueprintService, reveal: Reveal) {
  const r = Router()
  const root = () => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    return p.path
  }

  r.get('/api/blueprint', async (_req, res) => {
    res.json(await blueprint.get(root()))
  })

  r.post('/api/blueprint/start', async (req, res) => {
    const { fresh } = StartRequest.parse(req.body ?? {})
    res.json({ state: await blueprint.start(root(), { fresh }) })
  })

  r.post('/api/blueprint/cancel', async (_req, res) => {
    res.json({ state: await blueprint.cancel(root()) })
  })

  // Takes no path: the server reveals its own brief file, so a request can never point it elsewhere.
  r.post('/api/blueprint/reveal', async (_req, res) => {
    const { briefPath } = await blueprint.get(root())
    if (!briefPath) throw new HttpError(404, 'not_found', 'There is no blueprint file yet.')
    try {
      await reveal(briefPath)
    } catch {
      throw new HttpError(500, 'internal', 'Could not open the file manager.')
    }
    res.json({ ok: true })
  })

  return r
}
