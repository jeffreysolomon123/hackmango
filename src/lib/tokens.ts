// Measured token rates from the server, shared by every projection on screen.
// One fetch serves all subscribers; it refreshes on focus and every minute so
// projections pick up calls that just finished.

import { useMemo, useSyncExternalStore } from 'react'
import { project, type CallCount, type Projection, type TokenAgent, type TokenStats } from '../../shared/tokens'
import { api } from './api'

const REFRESH_MS = 60_000

let stats: TokenStats | null = null
let inflight: Promise<void> | null = null
let lastFetch = 0
const listeners = new Set<() => void>()

function refresh(force = false) {
  if (inflight || (!force && Date.now() - lastFetch < 5_000)) return
  lastFetch = Date.now()
  inflight = api<TokenStats>('GET', '/api/tokens')
    .then((s) => {
      stats = s
      for (const l of listeners) l()
    })
    .catch(() => {
      /* server offline: projections fall back to baselines */
    })
    .finally(() => (inflight = null))
}

let timer: number | undefined
const onFocus = () => refresh()

function subscribe(l: () => void) {
  listeners.add(l)
  if (listeners.size === 1) {
    refresh()
    timer = window.setInterval(() => refresh(true), REFRESH_MS)
    window.addEventListener('focus', onFocus)
  }
  return () => {
    listeners.delete(l)
    if (!listeners.size) {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }
}

export const useTokenStats = () => useSyncExternalStore(subscribe, () => stats)

/** Asks for fresh rates now, e.g. right after an agent action finished. */
export const refreshTokenStats = () => refresh(true)

/** Projected tokens for a set of calls, calibrated by this machine's measurements. */
export function useProjection(calls: CallCount[]): Projection & { mock: boolean; agent: TokenAgent } {
  const s = useTokenStats()
  const key = calls.map((c) => `${c.kind}:${c.count}`).join(',')
  const agent = s?.agent ?? 'claude-code'
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => ({ ...project(calls, s?.rates, agent), mock: !!s?.mock, agent }), [key, s, agent])
}
