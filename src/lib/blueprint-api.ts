// Blueprint API client and a polling hook (the planner is two agent calls, so
// polling every second while it runs is plenty and survives reloads for free).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlueprintChatResponse } from '../../shared/blueprint/chat'
import type { BlueprintResponse, BlueprintState } from '../../shared/blueprint/schemas'
import { api, errorMessage } from './api'

export const blueprintApi = {
  get: () => api<BlueprintResponse>('GET', '/api/blueprint'),
  start: (fresh = false) => api<{ state: BlueprintState }>('POST', '/api/blueprint/start', { fresh }),
  cancel: () => api<{ state: BlueprintState | null }>('POST', '/api/blueprint/cancel', {}),
  /** Shows BLUEPRINT.md in Explorer / Finder. */
  reveal: () => api<{ ok: true }>('POST', '/api/blueprint/reveal', {}),
}

/** Discuss: the saved conversation about the blueprint, and applying / undoing its edits. */
export const blueprintChatApi = {
  get: () => api<BlueprintChatResponse>('GET', '/api/blueprint/chat'),
  send: (message: string) => api<BlueprintChatResponse>('POST', '/api/blueprint/chat', { message }),
  retry: () => api<BlueprintChatResponse>('POST', '/api/blueprint/chat/retry', {}),
  cancel: () => api<BlueprintChatResponse>('POST', '/api/blueprint/chat/cancel', {}),
  clear: () => api<BlueprintChatResponse>('POST', '/api/blueprint/chat/clear', {}),
  apply: (editId: string) => api<BlueprintChatResponse>('POST', '/api/blueprint/chat/apply', { editId }),
  undo: (editId: string) => api<BlueprintChatResponse>('POST', '/api/blueprint/chat/undo', { editId }),
}

const POLL_MS = 1000

/** Loads the blueprint for the open project and keeps it fresh while a draft is running. */
export function useBlueprint(enabled: boolean, reloadKey: string) {
  const [data, setData] = useState<BlueprintResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const load = useCallback(async function load() {
    window.clearTimeout(timer.current)
    try {
      const next = await blueprintApi.get()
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
    blueprintApi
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

  const start = useCallback(
    async (fresh = false) => {
      await blueprintApi.start(fresh)
      await load()
    },
    [load],
  )
  const cancel = useCallback(async () => {
    await blueprintApi.cancel()
    await load()
  }, [load])

  return { data, error, loading: enabled && !data && !error, start, cancel, reload: load }
}
