// Loads a run's saved problem chat and polls while the agent is answering.

import { useCallback, useEffect, useState } from 'react'
import type { ChatState } from '../../../shared/finder/chat'
import { errorMessage } from '../../lib/api'
import { chatApi } from '../../lib/finder-api'

const POLL_MS = 1200

/** Loads a run's saved chat and polls while the agent is answering. */
export function useProblemChat(runId: string) {
  const [chat, setChat] = useState<ChatState | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setChat((await chatApi.get(runId)).chat)
      setError('')
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [runId])

  useEffect(() => {
    let closed = false
    chatApi
      .get(runId)
      .then((r) => !closed && setChat(r.chat))
      .catch((e) => !closed && setError(errorMessage(e)))
    return () => {
      closed = true
    }
  }, [runId])

  const thinking = chat?.status === 'thinking'
  useEffect(() => {
    if (!thinking) return
    const t = window.setInterval(load, POLL_MS)
    return () => window.clearInterval(t)
  }, [thinking, load])

  /** Runs a chat call and takes the state it returns. */
  const act = useCallback(async (call: () => Promise<{ chat: ChatState }>) => {
    try {
      setChat((await call()).chat)
      setError('')
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    }
  }, [])

  return {
    chat,
    error,
    send: (text: string) => act(() => chatApi.send(runId, text)),
    retry: () => act(() => chatApi.retry(runId)),
    cancel: () => act(() => chatApi.cancel(runId)),
    clear: () => act(() => chatApi.clear(runId)),
  }
}

export type ProblemChatHandle = ReturnType<typeof useProblemChat>
