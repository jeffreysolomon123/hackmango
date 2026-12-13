// Build API client and the hook behind the Build screen: it polls the server with a
// cursor into the build's event log and folds the new events into the screen's view.

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { Milestone } from '../../shared/blueprint/schemas'
import type { BuildResponse, BuildState } from '../../shared/build/schemas'
import { EMPTY_VIEW, reduceView } from '../pages/build/view'
import { api, errorMessage } from './api'

export const buildApi = {
  get: (after: number, run: string) => api<BuildResponse>('GET', `/api/build?after=${after}&run=${encodeURIComponent(run)}`),
  start: () => api<{ state: BuildState }>('POST', '/api/build/start', {}),
  pause: () => api<{ state: BuildState | null }>('POST', '/api/build/pause', {}),
  note: (text: string) => api<{ state: BuildState }>('POST', '/api/build/note', { text }),
}

const POLL_MS = 700
const TYPE_MS = 50

/** The build of the open project's blueprint, kept live while it runs. `key` changes with the blueprint. */
export function useBuild(enabled: boolean, key: string, milestones: Milestone[]) {
  const [state, setState] = useState<BuildState | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view, dispatch] = useReducer(reduceView, EMPTY_VIEW)

  const plan = useRef(milestones)
  useEffect(() => {
    plan.current = milestones
  }, [milestones])
  const cursor = useRef({ run: '', next: 0, first: true })
  const timer = useRef<number | undefined>(undefined)
  const flight = useRef({ busy: false, again: false, closed: false })

  const load = useCallback(async function load() {
    const f = flight.current
    if (f.closed) return
    // Two loads at once would apply the same events twice: queue the second.
    if (f.busy) {
      f.again = true
      return
    }
    f.busy = true
    window.clearTimeout(timer.current)
    try {
      const c = cursor.current
      const res = await buildApi.get(c.next, c.run)
      if (f.closed) return
      const run = res.state?.runId ?? ''
      if (run !== c.run) dispatch({ type: 'reset' })
      dispatch({ type: 'events', events: res.events, milestones: plan.current, instant: c.first })
      cursor.current = { run, next: res.next, first: false }
      setState(res.state)
      setError(null)
      if (res.state?.status === 'running') timer.current = window.setTimeout(load, POLL_MS)
    } catch (e) {
      if (f.closed) return
      setError(errorMessage(e))
      timer.current = window.setTimeout(load, POLL_MS * 4)
    } finally {
      f.busy = false
      setLoaded(true)
      if (f.again && !f.closed) {
        f.again = false
        void load()
      }
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    const f = { busy: false, again: false, closed: false }
    flight.current = f
    cursor.current = { run: '', next: 0, first: true }
    dispatch({ type: 'reset' })
    void load()
    return () => {
      f.closed = true
      window.clearTimeout(timer.current)
    }
  }, [enabled, key, load])

  // Type out new text and code.
  useEffect(() => {
    if (!view.typing) return
    const id = window.setInterval(() => dispatch({ type: 'tick' }), TYPE_MS)
    return () => window.clearInterval(id)
  }, [view.typing])

  const act = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await fn()
      } finally {
        await load()
      }
    },
    [load],
  )
  const start = useCallback(() => act(buildApi.start), [act])
  const pause = useCallback(() => act(buildApi.pause), [act])
  const note = useCallback((text: string) => act(() => buildApi.note(text)), [act])
  const open = useCallback((path: string) => dispatch({ type: 'open', path }), [])

  return { state, view, error, loading: enabled && !loaded, start, pause, note, open }
}
