// Finder API (spec §7): runs, SSE events with replay, and the run operations.

import { Router, type Request, type Response } from 'express'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { estimatePlan } from '../../shared/finder/plan.ts'
import { ChatSendRequest } from '../../shared/finder/chat.ts'
import { ConfirmContextRequest, CreateRunRequest, SelectRequest, type RunMeta } from '../../shared/finder/schemas.ts'
import type { ConfigStore } from '../config.ts'
import type { FinderChatService } from '../finder/chat.ts'
import type { FinderService } from '../finder/service.ts'
import { HttpError } from '../http.ts'
import type { ProjectState } from '../project/project.ts'
import { readEvents, subscribe, type LoggedEvent } from '../storage/events.ts'
import { createRun, eventsFile, isRunId, listRuns, readRun, stagesDir } from '../storage/runs.ts'

const HEARTBEAT_MS = 15_000

export function finderRoutes(project: ProjectState, config: ConfigStore, finder: FinderService, chat: FinderChatService) {
  const r = Router()

  const requireProject = () => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    return p.path
  }

  const requireRun = async (req: Request): Promise<{ root: string; meta: RunMeta }> => {
    const root = requireProject()
    const id = String(req.params.id)
    if (!isRunId(id)) throw new HttpError(404, 'not_found', 'Run not found.')
    const meta = await readRun(root, id)
    if (!meta) throw new HttpError(404, 'not_found', 'Run not found.')
    return { root, meta }
  }

  const planFor = async (meta: Pick<RunMeta, 'mode' | 'depth' | 'inputs'>) =>
    estimatePlan(meta.mode, meta.depth, {
      hasContextSource: !!(meta.inputs.hackathonUrl || meta.inputs.hackathonText?.trim()),
      concurrency: (await config.read()).maxConcurrentAgents,
    })

  r.post('/api/finder/runs', async (req, res) => {
    const root = requireProject()
    const body = CreateRunRequest.parse(req.body)
    const { models } = await config.read()
    const meta = await createRun(root, body, models)
    res.status(201).json({ runId: meta.id, run: meta, plan: await planFor(meta) })
  })

  r.get('/api/finder/runs', async (_req, res) => {
    res.json({ runs: await listRuns(requireProject()) })
  })

  r.get('/api/finder/runs/:id', async (req, res) => {
    const { root, meta } = await requireRun(req)
    // Every stage file written so far, keyed by file name. They were validated on write.
    const outputs: Record<string, unknown> = {}
    let files: string[] = []
    try {
      files = (await readdir(stagesDir(root, meta.id))).filter((f) => f.endsWith('.json') && !f.startsWith('.'))
    } catch {
      /* no stages yet */
    }
    for (const f of files.sort()) {
      try {
        outputs[f] = JSON.parse(await readFile(join(stagesDir(root, meta.id), f), 'utf8'))
      } catch {
        /* skip a file being rewritten */
      }
    }
    res.json({ run: meta, plan: await planFor(meta), outputs })
  })

  // SSE: replay from line `from` (or Last-Event-ID + 1), then stream live events.
  r.get('/api/finder/runs/:id/events', async (req: Request, res: Response) => {
    const { root, meta } = await requireRun(req)
    const lastId = req.headers['last-event-id']
    const fromQuery = Number(req.query.from)
    const from = Number.isInteger(fromQuery) && fromQuery >= 0 ? fromQuery : lastId !== undefined ? Number(lastId) + 1 || 0 : 0

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders()

    let lastSent = from - 1
    const send = (e: LoggedEvent) => {
      if (e.line <= lastSent) return
      lastSent = e.line
      res.write(`id: ${e.line}\ndata: ${JSON.stringify(e.event)}\n\n`)
    }

    // Subscribe before reading the file so nothing written in between is lost;
    // buffer live events until the replay is done, then drop duplicates by line.
    const buffered: LoggedEvent[] = []
    let replaying = true
    const unsubscribe = subscribe(meta.id, (e) => (replaying ? buffered.push(e) : send(e)))
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS)
    req.on('close', () => {
      clearInterval(heartbeat)
      unsubscribe()
    })

    for (const e of await readEvents(eventsFile(root, meta.id), from)) send(e)
    replaying = false
    for (const e of buffered.sort((a, b) => a.line - b.line)) send(e)
  })

  r.post('/api/finder/runs/:id/start', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ run: await finder.start(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/confirm-context', async (req, res) => {
    const { root, meta } = await requireRun(req)
    const { hackathonContext } = ConfirmContextRequest.parse(req.body)
    res.json({ run: await finder.confirmContext(root, meta.id, hackathonContext) })
  })

  r.post('/api/finder/runs/:id/cancel', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ run: await finder.cancel(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/finish', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ run: await finder.finish(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/resume', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ run: await finder.resume(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/select', async (req, res) => {
    const { root, meta } = await requireRun(req)
    const { candidateId, proposalId } = SelectRequest.parse(req.body)
    res.json({ selected: await finder.select(root, meta.id, candidateId, proposalId) })
  })

  // Problem chat: one saved conversation per finished run. Sending returns at
  // once with status "thinking"; the page polls GET until the answer is saved.
  r.get('/api/finder/runs/:id/chat', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ chat: await chat.get(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/chat', async (req, res) => {
    const { root, meta } = await requireRun(req)
    const { message } = ChatSendRequest.parse(req.body)
    res.status(202).json({ chat: await chat.send(root, meta, message) })
  })

  r.post('/api/finder/runs/:id/chat/retry', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.status(202).json({ chat: await chat.retry(root, meta) })
  })

  r.post('/api/finder/runs/:id/chat/cancel', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ chat: await chat.cancel(root, meta.id) })
  })

  r.post('/api/finder/runs/:id/chat/clear', async (req, res) => {
    const { root, meta } = await requireRun(req)
    res.json({ chat: await chat.clear(root, meta.id) })
  })

  return r
}
