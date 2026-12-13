// Blueprint API: GET /api/blueprint (state + saved outputs), POST start / cancel,
// POST reveal (shows BLUEPRINT.md in the system file manager).
// The page polls GET while a draft runs; the planner is two calls, so no SSE.

import { Router } from 'express'
import { z } from 'zod'
import { BlueprintChatSendRequest, BlueprintEditRequest } from '../../shared/blueprint/chat.ts'
import type { BlueprintChatService } from '../blueprint/chat.ts'
import type { BlueprintService } from '../blueprint/service.ts'
import { HttpError } from '../http.ts'
import type { Reveal } from '../os/reveal.ts'
import type { ProjectState } from '../project/project.ts'

const StartRequest = z.object({ fresh: z.boolean().default(false) })

export function blueprintRoutes(project: ProjectState, blueprint: BlueprintService, chat: BlueprintChatService, reveal: Reveal) {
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

  // Discuss: a saved conversation about the finished blueprint. Sending returns at once
  // with status "thinking"; the page polls GET. Apply / undo rewrite the blueprint.
  r.get('/api/blueprint/chat', async (_req, res) => {
    res.json(await chat.get(root()))
  })

  r.post('/api/blueprint/chat', async (req, res) => {
    const { message } = BlueprintChatSendRequest.parse(req.body)
    res.status(202).json(await chat.send(root(), message))
  })

  r.post('/api/blueprint/chat/retry', async (_req, res) => {
    res.status(202).json(await chat.retry(root()))
  })

  r.post('/api/blueprint/chat/cancel', async (_req, res) => {
    res.json(await chat.cancel(root()))
  })

  r.post('/api/blueprint/chat/clear', async (_req, res) => {
    res.json(await chat.clear(root()))
  })

  r.post('/api/blueprint/chat/apply', async (req, res) => {
    const { editId } = BlueprintEditRequest.parse(req.body)
    res.json(await chat.apply(root(), editId))
  })

  r.post('/api/blueprint/chat/undo', async (req, res) => {
    const { editId } = BlueprintEditRequest.parse(req.body)
    res.json(await chat.undo(root(), editId))
  })

  return r
}
