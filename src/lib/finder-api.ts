// Finder API client and live-run hooks.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RunPlan } from '../../shared/finder/plan'
import type {
  CreateRunRequest,
  FinderEvent,
  HackathonContext,
  RunMeta,
  SelectedProblem,
} from '../../shared/finder/schemas'
import type { ChatState } from '../../shared/finder/chat'
import { api } from './api'

export type ProjectInfo = { path: string; name: string }
export type AgentStatusInfo = {
  name: 'claude-code' | 'codex' | 'antigravity' | 'mock'
  installed: boolean
  version: string | null
  loggedIn: boolean | null
  mock: boolean
  message: string | null
  runner: { active: number; queued: number; concurrency: number }
}
export type RunState = { run: RunMeta; plan: RunPlan; outputs: Record<string, unknown> }

export const projectApi = {
  get: () => api<{ project: ProjectInfo | null; recentProjects: { path: string; openedAt: string }[] }>('GET', '/api/project'),
  open: (path: string) => api<{ project: ProjectInfo & { interruptedRuns: string[] } }>('POST', '/api/project/open', { path }),
  list: (path?: string) =>
    api<{ path: string; parent: string | null; entries: { name: string; path: string }[] }>(
      'GET',
      `/api/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`,
    ),
  selected: () => api<{ selected: SelectedProblem | null }>('GET', '/api/project/selected'),
  pickNative: () => api<{ path: string }>('POST', '/api/pick-folder'),
}

export type ServerAgent = 'claude-code' | 'codex' | 'antigravity'

export const agentApi = {
  status: (refresh = false) => api<AgentStatusInfo>('GET', `/api/agent/status${refresh ? '?refresh=1' : ''}`),
  /** The agent that runs the pipeline, from ~/.hackmango/config.json. */
  current: () => api<{ agent: ServerAgent }>('GET', '/api/agent'),
  select: (agent: ServerAgent) => api<{ agent: ServerAgent; status: AgentStatusInfo }>('POST', '/api/agent/select', { agent }),
}

export const finderApi = {
  list: () => api<{ runs: RunMeta[] }>('GET', '/api/finder/runs'),
  get: (id: string) => api<RunState>('GET', `/api/finder/runs/${id}`),
  create: (req: CreateRunRequest) => api<{ runId: string; run: RunMeta; plan: RunPlan }>('POST', '/api/finder/runs', req),
  start: (id: string) => api<{ run: RunMeta }>('POST', `/api/finder/runs/${id}/start`, {}),
  confirm: (id: string, hackathonContext: HackathonContext) =>
    api<{ run: RunMeta }>('POST', `/api/finder/runs/${id}/confirm-context`, { hackathonContext }),
  cancel: (id: string) => api<{ run: RunMeta }>('POST', `/api/finder/runs/${id}/cancel`, {}),
  /** Stop researching and show results from what was found so far. */
  finish: (id: string) => api<{ run: RunMeta }>('POST', `/api/finder/runs/${id}/finish`, {}),
  resume: (id: string) => api<{ run: RunMeta }>('POST', `/api/finder/runs/${id}/resume`, {}),
  select: (id: string, candidateId: string, proposalId?: string) =>
    api<{ selected: SelectedProblem }>('POST', `/api/finder/runs/${id}/select`, { candidateId, proposalId }),
}

/** The saved problem chat of a finished run. */
export const chatApi = {
  get: (id: string) => api<{ chat: ChatState }>('GET', `/api/finder/runs/${id}/chat`),
  send: (id: string, message: string) => api<{ chat: ChatState }>('POST', `/api/finder/runs/${id}/chat`, { message }),
  retry: (id: string) => api<{ chat: ChatState }>('POST', `/api/finder/runs/${id}/chat/retry`, {}),
  cancel: (id: string) => api<{ chat: ChatState }>('POST', `/api/finder/runs/${id}/chat/cancel`, {}),
  clear: (id: string) => api<{ chat: ChatState }>('POST', `/api/finder/runs/${id}/chat/clear`, {}),
}

/* ---------------------------------------------------------------- active run id, per project */

const runKey = (projectPath: string) => `hackmate.finder.run:${projectPath}`

export function readActiveRun(projectPath: string): string | null {
  try {
    return localStorage.getItem(runKey(projectPath))
  } catch {
    return null
  }
}
export function writeActiveRun(projectPath: string, runId: string | null) {
  try {
    if (runId) localStorage.setItem(runKey(projectPath), runId)
    else localStorage.removeItem(runKey(projectPath))
  } catch {
    /* storage unavailable: the run id lives in memory only */
  }
}

/* ---------------------------------------------------------------- live run */

export type LoggedEvent = { line: number; event: FinderEvent }

/**
 * Loads a run and keeps it live: the SSE stream replays the whole event log, then
 * streams new events. EventSource reconnects by itself and resumes after the last
 * event id it saw. Run state is re-fetched (throttled) whenever a stage or the run
 * changes status.
 */
export function useLiveRun(runId: string | null) {
  // Stored with the run id they belong to, so switching runs never shows stale data
  // (no reset-in-effect needed: anything for another run is simply ignored).
  const [stored, setStored] = useState<{ runId: string; state: RunState } | null>(null)
  const [log, setLog] = useState<{ runId: string; events: LoggedEvent[] }>({ runId: '', events: [] })
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const pending = useRef<number | undefined>(undefined)

  const refresh = useCallback(async () => {
    if (!runId) return
    try {
      const state = await finderApi.get(runId)
      setStored({ runId, state })
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [runId])

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(pending.current)
    pending.current = window.setTimeout(refresh, 120)
  }, [refresh])

  useEffect(() => {
    if (!runId) return
    let closed = false
    finderApi
      .get(runId)
      .then((state) => !closed && setStored({ runId, state }))
      .catch((e) => !closed && setError((e as Error).message))
    const es = new EventSource(`/api/finder/runs/${runId}/events?from=0`)
    const seen = new Set<number>()
    es.onopen = () => setConnected(true)
    es.onerror = () => setConnected(false)
    es.onmessage = (m) => {
      const line = Number(m.lastEventId)
      if (seen.has(line)) return
      seen.add(line)
      const event = JSON.parse(m.data) as FinderEvent
      setLog((prev) => (prev.runId === runId ? { runId, events: [...prev.events, { line, event }] } : { runId, events: [{ line, event }] }))
      if (/^(stage_|run_|gate_|error$)/.test(event.type) || event.type === 'agent_call') scheduleRefresh()
    }
    return () => {
      closed = true
      es.close()
      window.clearTimeout(pending.current)
    }
  }, [runId, refresh, scheduleRefresh])

  const state = stored && stored.runId === runId ? stored.state : null
  const events = log.runId === runId ? log.events : []
  return { state, events, error, connected, refresh }
}

/** Ticking clock for elapsed-time displays. */
export function useTicker(active: boolean, ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(id)
  }, [active, ms])
  return now
}

export function formatDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`
}
