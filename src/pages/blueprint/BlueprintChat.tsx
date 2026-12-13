// Discuss: the chat bubble on the finished Blueprint. Ask anything about the plan,
// or ask for any change; the agent drafts it as an edit the team can apply (and
// undo). Applying rewrites the blueprint on the server, so the page, BLUEPRINT.md,
// Build and the Deck all follow. Saved per blueprint, so it survives a reload.

import { useCallback, useEffect, useState } from 'react'
import { Check, Undo2, Wand2 } from 'lucide-react'
import type { BlueprintChatMessage, BlueprintChatResponse, BlueprintChatState, BlueprintEdit } from '../../../shared/blueprint/chat'
import { FloatingChat } from '../../components/chat/FloatingChat'
import { Button } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { blueprintChatApi } from '../../lib/blueprint-api'

const POLL_MS = 1200

const STARTERS = [
  'Why this stack? Is there a simpler one for our team?',
  'We are short on time: cut the plan down to the must-haves.',
  'Swap one part of the stack for something we know better.',
  'Add a feature that would impress the judges, and plan the tasks for it.',
]

/** Loads the saved chat, polls while the agent answers, and tells the page when the blueprint changed. */
function useBlueprintChat(onBlueprintChanged: () => void) {
  const [chat, setChat] = useState<BlueprintChatState | null>(null)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')

  const take = useCallback((r: BlueprintChatResponse) => {
    setChat(r.chat)
    setRevision(r.revision)
    setError('')
  }, [])

  const load = useCallback(async () => {
    try {
      take(await blueprintChatApi.get())
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [take])

  useEffect(() => {
    let closed = false
    blueprintChatApi
      .get()
      .then((r) => !closed && take(r))
      .catch((e) => !closed && setError(errorMessage(e)))
    return () => {
      closed = true
    }
  }, [take])

  const thinking = chat?.status === 'thinking'
  useEffect(() => {
    if (!thinking) return
    const t = window.setInterval(load, POLL_MS)
    return () => window.clearInterval(t)
  }, [thinking, load])

  const act = async (call: () => Promise<BlueprintChatResponse>, editsBlueprint = false) => {
    try {
      take(await call())
      if (editsBlueprint) onBlueprintChanged()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    }
  }

  return {
    chat,
    revision,
    error,
    send: (text: string) => act(() => blueprintChatApi.send(text)),
    retry: () => act(blueprintChatApi.retry),
    cancel: () => act(blueprintChatApi.cancel),
    clear: () => act(blueprintChatApi.clear),
    apply: (id: string) => act(() => blueprintChatApi.apply(id), true),
    undo: (id: string) => act(() => blueprintChatApi.undo(id), true),
  }
}

/** Which edit can be undone: the applied one whose revision is still the blueprint's current one. */
const isLatest = (e: BlueprintEdit, revision: number) => !!e.appliedAt && !e.undoneAt && e.appliedRevision === revision

function EditCard({ e, revision, busy, onApply, onUndo }: { e: BlueprintEdit; revision: number; busy: boolean; onApply: () => void; onUndo: () => void }) {
  const applied = !!e.appliedAt && !e.undoneAt
  const outdated = !applied && e.baseRevision !== revision
  const parts = [e.strategy && 'strategy', e.plan && 'build plan'].filter(Boolean).join(' and ')
  return (
    <div className="card mt-4 p-4">
      <p className="flex items-center gap-2 text-xs text-fg-3">
        <Wand2 size={12} strokeWidth={1.75} aria-hidden />
        proposed change · {parts}
        {applied && <span className="ml-auto font-medium text-ok">applied</span>}
        {e.undoneAt && <span className="ml-auto">undone</span>}
      </p>
      <p className="mt-1.5 text-base font-bold tracking-tight">{e.summary}</p>
      <ul className="mt-3 flex flex-col gap-1.5 border-t border-line pt-3 text-sm text-fg-2">
        {e.changes.map((c) => (
          <li key={c} className="flex gap-2">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-fg-3" aria-hidden />
            <span className="min-w-0">{c}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {applied ? (
          isLatest(e, revision) ? (
            <Button size="sm" variant="ghost" icon={Undo2} loading={busy} onClick={onUndo}>
              Undo
            </Button>
          ) : (
            <span className="flex items-center gap-1.5 text-xs text-fg-3">
              <Check size={12} strokeWidth={2} aria-hidden /> In the blueprint. Later changes were made on top of it.
            </span>
          )
        ) : outdated ? (
          <span className="text-xs text-fg-3">The blueprint has changed since this was drafted. Ask again for an up-to-date version.</span>
        ) : (
          <>
            <Button size="sm" variant="primary" icon={Check} loading={busy} onClick={onApply}>
              {e.undoneAt ? 'Apply again' : 'Apply to blueprint'}
            </Button>
            <span className="text-xs text-fg-3">Updates BLUEPRINT.md, the build and the deck.</span>
          </>
        )}
      </div>
    </div>
  )
}

/** The floating "Discuss" bubble and the floating chat panel it opens. */
export function BlueprintChat({ productName, onBlueprintChanged }: { productName: string; onBlueprintChanged: () => void }) {
  const h = useBlueprintChat(onBlueprintChanged)
  const [busyId, setBusyId] = useState<string | null>(null)
  const onEdit = (fn: (id: string) => Promise<boolean>) => async (id: string) => {
    setBusyId(id)
    await fn(id)
    setBusyId(null)
  }
  return (
    <FloatingChat<BlueprintChatMessage>
      title="Discuss the blueprint"
      meta={`Ask anything about ${productName}, or ask for any change. Edits are drafted for you to apply, and can be undone.`}
      fabAria="Discuss or change the blueprint"
      starters={STARTERS}
      placeholder="Ask a question, or say what to change"
      chat={h.chat}
      error={h.error}
      onSend={h.send}
      onRetry={h.retry}
      onCancel={h.cancel}
      onClear={h.clear}
      renderExtra={(m) => m.edit && <EditCard e={m.edit} revision={h.revision} busy={busyId === m.edit.id} onApply={() => onEdit(h.apply)(m.edit!.id)} onUndo={() => onEdit(h.undo)(m.edit!.id)} />}
    />
  )
}
