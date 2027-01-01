// Build API: GET /api/build (state + new events since a cursor), POST start / pause / note / ask,
// and preview (GET, start, stop): the app as built so far.
// The page polls GET while a build runs, passing the cursor it got last time.

import { Router } from 'express'
import { z } from 'zod'
import { BuildModel } from '../../shared/build/schemas.ts'
import type { BuildService } from '../build/service.ts'
import { HttpError } from '../http.ts'
import type { ProjectState } from '../project/project.ts'

const Cursor = z.object({ after: z.coerce.number().int().min(0).default(0), run: z.string().max(80).default('') })
const StartRequest = z.object({ model: BuildModel.nullable().default(null), stops: z.boolean().default(false) })
const NoteRequest = z.object({ text: z.string().trim().min(1, 'Write a message first.').max(2000) })

export function buildRoutes(project: ProjectState, build: BuildService) {
  const r = Router()
  const root = () => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    return p.path
  }

  r.get('/api/build', async (req, res) => {
    const { after, run } = Cursor.parse(req.query)
    res.json(await build.get(root(), after, run))
  })

  r.post('/api/build/start', async (req, res) => {
    const { model, stops } = StartRequest.parse(req.body ?? {})
    res.json({ state: await build.start(root(), model, stops) })
  })

  r.post('/api/build/pause', async (_req, res) => {
    res.json({ state: await build.pause(root()) })
  })

  r.get('/api/build/preview', (_req, res) => {
    res.json({ preview: build.preview(root()) })
  })

  // Takes no command: it runs the one saved with the build, which the page shows.
  r.post('/api/build/preview/start', async (_req, res) => {
    res.json({ preview: await build.startPreview(root()) })
  })

  r.post('/api/build/preview/stop', async (_req, res) => {
    await build.stopPreview(root())
    res.json({ preview: null })
  })

  r.post('/api/build/ask', async (req, res) => {
    const { text } = NoteRequest.parse(req.body ?? {})
    res.json({ state: await build.ask(root(), text) })
  })

  r.post('/api/build/note', async (req, res) => {
    const { text } = NoteRequest.parse(req.body ?? {})
    res.json({ state: await build.note(root(), text) })
  })

  return r
}
