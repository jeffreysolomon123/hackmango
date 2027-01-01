// Deck API client and a polling hook (the draft is one agent call, so polling
// every second while it runs is plenty and survives reloads for free).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { DeckChatState } from '../../shared/deck/chat'
import type { Deck, DeckResponse, DeckState } from '../../shared/deck/schemas'
import { api, ApiRequestError, errorMessage } from './api'

export const deckApi = {
  get: () => api<DeckResponse>('GET', '/api/deck'),
  start: () => api<{ state: DeckState }>('POST', '/api/deck/start', {}),
  cancel: () => api<{ state: DeckState | null }>('POST', '/api/deck/cancel', {}),
  save: (deck: Deck) => api<{ deck: Deck }>('POST', '/api/deck/save', { deck }),
  /** Uploads a picture; answers with the URL to use as an image element's src. */
  upload: async (file: Blob): Promise<string> => {
    const res = await fetch('/api/deck/assets', { method: 'POST', headers: { 'Content-Type': file.type }, body: file }).catch(() => null)
    if (!res) throw new ApiRequestError(0, 'network', 'The hackmate server is not running.')
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiRequestError(res.status, data?.error?.code ?? 'internal', data?.error?.message ?? 'Could not upload the picture.')
    return data.url as string
  },
}

/** The deck chat: a saved conversation; edits are applied by the editor, which reports back with mark(). */
export const deckChatApi = {
  get: () => api<{ chat: DeckChatState }>('GET', '/api/deck/chat'),
  send: (message: string, slideId: string | null) => api<{ chat: DeckChatState }>('POST', '/api/deck/chat', { message, slideId }),
  retry: () => api<{ chat: DeckChatState }>('POST', '/api/deck/chat/retry', {}),
  cancel: () => api<{ chat: DeckChatState }>('POST', '/api/deck/chat/cancel', {}),
  clear: () => api<{ chat: DeckChatState }>('POST', '/api/deck/chat/clear', {}),
  mark: (editId: string, applied: boolean) => api<{ chat: DeckChatState }>('POST', '/api/deck/chat/mark', { editId, applied }),
}

const POLL_MS = 1000

/** Loads the deck for the open project and keeps it fresh while a draft is running. */
export function useDeck(enabled: boolean, reloadKey: string) {
  const [data, setData] = useState<DeckResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const closed = useRef(false)

  const load = useCallback(async function load() {
    window.clearTimeout(timer.current)
    try {
      const next = await deckApi.get()
      if (closed.current) return
      setData(next)
      setError(null)
      if (next.state?.status === 'running') timer.current = window.setTimeout(load, POLL_MS)
    } catch (e) {
      if (!closed.current) setError(errorMessage(e))
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    closed.current = false
    deckApi
      .get()
      .then((next) => {
        if (closed.current) return
        setData(next)
        setError(null)
        if (next.state?.status === 'running') timer.current = window.setTimeout(load, POLL_MS)
      })
      .catch((e) => !closed.current && setError(errorMessage(e)))
    return () => {
      closed.current = true
      window.clearTimeout(timer.current)
    }
  }, [enabled, reloadKey, load])

  const start = useCallback(async () => {
    await deckApi.start()
    await load()
  }, [load])
  const cancel = useCallback(async () => {
    await deckApi.cancel()
    await load()
  }, [load])

  return { data, error, loading: enabled && !data && !error, start, cancel }
}
