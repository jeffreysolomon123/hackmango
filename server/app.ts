// Builds the Express app without listening, so tests can mount it on a random port.

import express from 'express'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { AgentService, createAdapter } from './agents/index.ts'
import type { AgentAdapter, AgentStatus } from './agents/types.ts'
import { ConfigStore } from './config.ts'
import { BlueprintChatService } from './blueprint/chat.ts'
import { BlueprintService } from './blueprint/service.ts'
import { DeckChatService } from './deck/chat.ts'
import { BuildService } from './build/service.ts'
import { DeckService } from './deck/service.ts'
import { FinderChatService } from './finder/chat.ts'
import { FinderService } from './finder/service.ts'
import { IntakeService } from './intake/service.ts'
import { mockVerify, verifyAll, type Verifier } from './finder/verify.ts'
import { errorMiddleware, localOnly } from './http.ts'
import { ProjectState } from './project/project.ts'
import { agentRoutes } from './routes/agent.ts'
import { revealInFileManager, type Reveal } from './os/reveal.ts'
import { blueprintRoutes } from './routes/blueprint.ts'
import { buildRoutes } from './routes/build.ts'
import { deckRoutes } from './routes/deck.ts'
import { chatRoutes } from './routes/chat.ts'
import { finderRoutes } from './routes/finder.ts'
import { intakeRoutes } from './routes/intake.ts'
import { projectRoutes } from './routes/project.ts'
import { noPageReader, pageReader, type PageReader } from './web/page-text.ts'

export const DEFAULT_UI_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173']

export type AppOptions = {
  /** Where config.json lives. Default ~/.hackmango. */
  configDir?: string
  /** Root for the folder browser and project picker. Default: the user's home folder. */
  homeDir?: string
  allowedOrigins?: string[]
  /** Tests inject a MockAdapter (and a fake status); production picks Claude Code or the mock from MOCK_AGENT. */
  agent?: { adapter?: AgentAdapter; status?: () => Promise<AgentStatus>; concurrency?: number }
  /** Evidence URL checker. Default: real HTTP, or an offline stand-in when the agent is the mock. */
  verify?: Verifier
  /** Hackathon page reader. Default: real HTTP, or nothing when the agent is the mock (fixtures stand in). */
  readPages?: PageReader
  /** Opens the file manager at a file. Tests pass a fake so nothing opens on screen. */
  reveal?: Reveal
  /** The built UI (vite's dist/). The `hackmango` command serves it on the API's own port; dev uses Vite instead. */
  uiDir?: string
  /** Reported by GET /api/health. */
  version?: string
}

export function createApp(opts: AppOptions = {}) {
  const config = new ConfigStore(opts.configDir)
  const ownerId = randomUUID()
  const project = new ProjectState(config, opts.homeDir ?? homedir(), ownerId)
  const agents = new AgentService(
    opts.agent?.adapter ?? createAdapter({ defaultAgent: 'claude-code' }),
    opts.agent?.concurrency ?? 3,
    opts.agent?.status,
    // Tests inject an adapter; keep their measurements out of the real ~/.hackmango.
    opts.agent?.adapter ? null : config.dir,
    !!opts.agent?.adapter,
  )
  // Apply the configured agent and concurrency once the config file has been read.
  void config.read().then(
    (c) => {
      agents.select(c)
      if (opts.agent?.concurrency === undefined) agents.runner.setConcurrency(c.maxConcurrentAgents)
    },
    () => {},
  )

  const verify: Verifier = opts.verify ?? (agents.adapter.name === 'mock' ? mockVerify : (items) => verifyAll(items))
  const readPages: PageReader = opts.readPages ?? (agents.adapter.name === 'mock' ? noPageReader : pageReader())
  const finder = new FinderService({ runner: agents.runner, config, verify, ownerId, readPages })
  const blueprint = new BlueprintService({ runner: agents.runner, config, ownerId })
  const blueprintChat = new BlueprintChatService({ runner: agents.runner, config, blueprint })
  const build = new BuildService({ runner: agents.runner, config, blueprint })
  const deck = new DeckService({ runner: agents.runner, config, blueprint })
  const deckChat = new DeckChatService({ runner: agents.runner, config, deck })
  const intake = new IntakeService({ runner: agents.runner, config, readPages })
  const finderChat = new FinderChatService({ runner: agents.runner, config })

  const app = express()
  app.disable('x-powered-by')
  app.use(localOnly(opts.allowedOrigins ?? DEFAULT_UI_ORIGINS))
  app.use(express.json({ limit: '1mb' }))
  // Lets a second `hackmango` find this one and hand it the folder instead of starting another server.
  app.get('/api/health', (_req, res) => {
    res.json({ app: 'hackmango', version: opts.version ?? 'dev', pid: process.pid })
  })
  app.use(chatRoutes())
  app.use(projectRoutes(project, config))
  app.use(agentRoutes(agents, config))
  app.use(finderRoutes(project, config, finder, finderChat))
  app.use(blueprintRoutes(project, blueprint, blueprintChat, opts.reveal ?? revealInFileManager))
  app.use(buildRoutes(project, build))
  app.use(deckRoutes(project, deck, deckChat))
  app.use(intakeRoutes(project, intake))
  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'not_found', message: 'No such endpoint.' } }))
  if (opts.uiDir) {
    const uiDir = opts.uiDir
    app.use(express.static(uiDir, { index: false }))
    // Client-side routes (/blueprint, /settings, ...) all load the app shell.
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(uiDir, 'index.html')) : next()))
  }
  app.use(errorMiddleware)

  return { app, config, project, agents, finder, finderChat, blueprint, blueprintChat, build, deck, deckChat, intake }
}
