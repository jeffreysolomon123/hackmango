// Intake API client and a polling hook (one agent call; poll every second while it runs).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { HackathonContext } from '../../shared/finder/schemas'
import type { IntakeResponse, IntakeState } from '../../shared/intake/schemas'
import { api, errorMessage } from './api'

export type { IntakeResponse, IntakeState }

export const intakeApi = {
  get: () => api<IntakeResponse>('GET', '/api/intake'),
  parse: (src: { url: string | null; text: string | null }) => api<{ state: IntakeState }>('POST', '/api/intake/parse', src),
  cancel: () => api<{ state: IntakeState | null }>('POST', '/api/intake/cancel', {}),
  confirm: (hackathonContext: HackathonContext) => api<{ confirmed: HackathonContext }>('POST', '/api/intake/confirm', { hackathonContext }),
}

const POLL_MS = 1000

export function useIntake(enabled: boolean, reloadKey: string) {
  const [data, setData] = useState<IntakeResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async function load() {
    window.clearTimeout(timer.current)
    try {
      const next = await intakeApi.get()
      setData(next)
      setError(null)
      if (next.state?.status === 'running') timer.current = window.setTimeout(load, POLL_MS)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    let closed = false
    intakeApi
      .get()
      .then((next) => {
        if (closed) return
        setData(next)
        setError(null)
        if (next.state?.status === 'running') timer.current = window.setTimeout(load, POLL_MS)
      })
      .catch((e) => !closed && setError(errorMessage(e)))
    return () => {
      closed = true
      window.clearTimeout(timer.current)
    }
  }, [enabled, reloadKey, load])

  const parse = useCallback(
    async (src: { url: string | null; text: string | null }) => {
      await intakeApi.parse(src)
      await load()
    },
    [load],
  )
  const cancel = useCallback(async () => {
    await intakeApi.cancel()
    await load()
  }, [load])
  const confirm = useCallback(
    async (ctx: HackathonContext) => {
      await intakeApi.confirm(ctx)
      await load()
    },
    [load],
  )

  return { data, error, loading: enabled && !data && !error, parse, cancel, confirm }
}
