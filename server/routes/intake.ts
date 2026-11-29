// Intake API: GET /api/intake, POST parse / cancel / confirm.

import { Router } from 'express'
import { z } from 'zod'
import { HackathonContext } from '../../shared/finder/schemas.ts'
import { HttpError } from '../http.ts'
import { IntakeSource } from '../../shared/intake/schemas.ts'
import type { IntakeService } from '../intake/service.ts'
import type { ProjectState } from '../project/project.ts'

const ConfirmRequest = z.object({ hackathonContext: HackathonContext })

export function intakeRoutes(project: ProjectState, intake: IntakeService) {
  const r = Router()
  const root = () => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    return p.path
  }

  r.get('/api/intake', async (_req, res) => {
    res.json(await intake.get(root()))
  })

  r.post('/api/intake/parse', async (req, res) => {
    const body = (req.body ?? {}) as { url?: unknown; text?: unknown }
    const source = IntakeSource.parse({
      url: typeof body.url === 'string' && body.url.trim() ? body.url : null,
      text: typeof body.text === 'string' && body.text.trim() ? body.text : null,
    })
    res.json({ state: await intake.parse(root(), source) })
  })

  r.post('/api/intake/cancel', async (_req, res) => {
    res.json({ state: await intake.cancel(root()) })
  })

  r.post('/api/intake/confirm', async (req, res) => {
    const { hackathonContext } = ConfirmRequest.parse(req.body)
    res.json({ confirmed: await intake.confirm(root(), hackathonContext) })
  })

  return r
}
