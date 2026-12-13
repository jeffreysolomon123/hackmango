// GET /api/agent/status (spec §5, §7): installed, version, loggedIn, name.
// GET /api/tokens: measured token use, which calibrates the projections in the UI.

import { Router } from 'express'
import type { TokenStats } from '../../shared/tokens.ts'
import { statusOf, type AgentService } from '../agents/index.ts'
import { REAL_AGENTS, type RealAgentName } from '../agents/types.ts'
import type { ConfigStore } from '../config.ts'
import { HttpError } from '../http.ts'

const isRealAgent = (a: unknown): a is RealAgentName => (REAL_AGENTS as readonly unknown[]).includes(a)

export function agentRoutes(agents: AgentService, config: ConfigStore) {
  const r = Router()
  // Which agent runs the pipeline (Settings). Saved in ~/.hackmango/config.json.
  r.get('/api/agent', async (_req, res) => {
    const c = await config.read()
    res.json({ agent: c.defaultAgent, models: c.agentModels })
  })
  r.post('/api/agent/select', async (req, res) => {
    const agent = req.body?.agent
    if (!isRealAgent(agent)) throw new HttpError(400, 'bad_request', 'Unknown agent.')
    const c = await config.update((x) => {
      x.defaultAgent = agent
    })
    agents.select(c)
    // Under MOCK_AGENT the mock stays in charge; the choice is saved for real runs.
    const status = await agents.status(true)
    res.json({ agent: c.defaultAgent, status: { ...status, runner: agents.runner.stats } })
  })
  r.get('/api/agent/check/:name', async (req, res) => {
    const name = req.params.name
    if (!isRealAgent(name)) throw new HttpError(400, 'bad_request', 'Unknown agent.')
    res.json(await statusOf(name))
  })
  r.get('/api/agent/status', async (req, res) => {
    const status = await agents.status(req.query.refresh === '1')
    res.json({ ...status, runner: agents.runner.stats })
  })
  // Measured tokens per call kind, for the projections next to every agent action.
  r.get('/api/tokens', async (_req, res) => {
    const agent = agents.adapter.name === 'mock' ? (await config.read()).defaultAgent : agents.adapter.name
    const stats: TokenStats = { ...(await agents.ledger.stats(agent)), agent, mock: agents.adapter.name === 'mock' }
    res.json(stats)
  })
  return r
}
