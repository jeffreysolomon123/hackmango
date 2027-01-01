// The deck's floating chat: ask for feedback or any change. An edit that
// arrives while the editor is open is applied straight away (an undo step like any
// other) and shown as a card with Undo; one that arrived while it was closed waits for a click.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Undo2, Wand2 } from 'lucide-react'
import type { DeckChatMessage, DeckChatState, DeckEdit } from '../../../shared/deck/chat'
import { FloatingChat } from '../../components/chat/FloatingChat'
import { Button } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { deckChatApi } from '../../lib/deck-api'

const POLL_MS = 1200

const STARTERS = [
  'How would a judge react to this deck? Be honest.',
  'Tighten every slide to fit the time limit.',
  'Give it a different look that suits our product.',
  'Add a slide comparing us with what people use today.',
]

function EditCard({ e, canUndo, busy, onApply, onUndo }: { e: DeckEdit; canUndo: boolean; busy: boolean; onApply: () => void; onUndo: () => void }) {
  const applied = !!e.appliedAt || canUndo
  return (
    <div className="card mt-3 p-3.5">
      <p className="flex items-center gap-2 text-xs text-fg-3">
        <Wand2 size={12} strokeWidth={1.75} aria-hidden /> {applied ? 'changed in your deck' : 'not in your deck'}
      </p>
      <p className="mt-1 text-sm font-bold tracking-tight">{e.summary}</p>
      <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-2 text-sm text-fg-2">
        {e.changes.map((c) => (
          <li key={c} className="flex gap-2">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-fg-3" aria-hidden />
            <span className="min-w-0">{c}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {applied ? (
          canUndo ? (
            <Button size="sm" variant="ghost" icon={Undo2} loading={busy} onClick={onUndo}>
              Undo
            </Button>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-fg-3">
              <Check size={12} strokeWidth={2} aria-hidden /> In the deck.
            </span>
          )
        ) : (
          <>
            <Button size="sm" variant="primary" icon={Check} loading={busy} onClick={onApply}>
              Apply to deck
            </Button>
            <span className="text-xs text-fg-3">Slides it only rewords keep your design.</span>
          </>
        )}
      </div>
    </div>
  )
}

export function DeckChat({
  slideId,
  onApply,
  onUndo,
  canUndo,
  flush,
}: {
  /** The slide open in the editor. */
  slideId: string
  /** Applies the edit to the editor's deck. */
  onApply: (e: DeckEdit) => void
  /** Puts the deck back as it was before this edit (this session only). */
  onUndo: (editId: string) => void
  canUndo: (editId: string) => boolean
  /** Saves pending edits, so the agent reads the deck as the team sees it. */
  flush: () => Promise<void>
}) {
  const [chat, setChat] = useState<DeckChatState | null>(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  const applyRef = useRef(onApply)
  useEffect(() => {
    applyRef.current = onApply
  })
  /** An answer is on its way, so the edit it brings is new: apply it. Older edits are never applied by themselves. */
  const waiting = useRef(false)
  const handled = useRef(new Set<string>())

  /** Takes the chat from the server, and applies the edit in an answer we were waiting for. */
  const receive = useCallback(async (next: DeckChatState) => {
    setChat(next)
    if (next.status === 'thinking') {
      waiting.current = true
      return
    }
    const edit = waiting.current && next.status === 'idle' ? next.messages.at(-1)?.edit : null
    waiting.current = false
    if (!edit || edit.appliedAt || handled.current.has(edit.id)) return
    handled.current.add(edit.id)
    applyRef.current(edit)
    setChat((await deckChatApi.mark(edit.id, true)).chat)
  }, [])

  const load = useCallback(async () => {
    try {
      await receive((await deckChatApi.get()).chat)
      setError('')
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [receive])

  useEffect(() => {
    let closed = false
    deckChatApi
      .get()
      .then((r) => (closed ? undefined : receive(r.chat)))
      .catch((e) => !closed && setError(errorMessage(e)))
    return () => {
      closed = true
    }
  }, [receive])

  const thinking = chat?.status === 'thinking'
  useEffect(() => {
    if (!thinking) return
    const t = window.setInterval(load, POLL_MS)
    return () => window.clearInterval(t)
  }, [thinking, load])

  const act = async (call: () => Promise<{ chat: DeckChatState }>) => {
    try {
      await receive((await call()).chat)
      setError('')
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    }
  }

  const mark = async (e: DeckEdit, applied: boolean) => {
    setBusyId(e.id)
    if (applied) onApply(e)
    else onUndo(e.id)
    await act(() => deckChatApi.mark(e.id, applied))
    setBusyId(null)
  }

  return (
    <FloatingChat<DeckChatMessage>
      title="Deck chat"
      meta="Ask for feedback or any change: wording, order, new slides, timing, the look. Changes are made in your deck straight away, and you can undo them."
      fabLabel="Chat"
      fabAria="Chat about the deck or change it"
      starters={STARTERS}
      placeholder="Ask, or say what to change"
      chat={chat}
      error={error}
      beforeSend={flush}
      onSend={(t) => act(() => deckChatApi.send(t, slideId))}
      onRetry={() => void act(deckChatApi.retry)}
      onCancel={() => void act(deckChatApi.cancel)}
      onClear={() => void act(deckChatApi.clear)}
      renderExtra={(m) => m.edit && <EditCard e={m.edit} canUndo={canUndo(m.edit.id)} busy={busyId === m.edit.id} onApply={() => mark(m.edit!, true)} onUndo={() => mark(m.edit!, false)} />}
    />
  )
}
