// GET /api/agent/status (spec §5, §7): installed, version, loggedIn, name.

import { Router } from 'express'
import type { AgentService } from '../agents/index.ts'

export function agentRoutes(agents: AgentService) {
  const r = Router()
  r.get('/api/agent/status', async (req, res) => {
    const status = await agents.status(req.query.refresh === '1')
    res.json({ ...status, runner: agents.runner.stats })
  })
  return r
}
