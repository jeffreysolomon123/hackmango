import { useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, LoaderCircle, Presentation, Square } from 'lucide-react'
import { problemKeyOf } from '../../shared/blueprint/schemas'
import type { DeckState } from '../../shared/deck/schemas'
import { useShell } from '../components/shell/shell-context'
import { deckCalls } from '../../shared/tokens'
import { Button, Callout, EmptyState, Page, PageHeader, PageSkeleton, TokenEstimate } from '../components/ui'
import { errorMessage } from '../lib/api'
import { useDeck } from '../lib/deck-api'
import { cn } from '../lib/cn'
import { formatDuration, useTicker } from '../lib/finder-api'
import { DeckBuilder } from './deck/DeckBuilder'

const DESCRIPTION = 'The pitch deck and demo script, drafted from your blueprint: what is on screen, what you say, and how long each part takes.'

/** Deck: the agent drafts the deck from the blueprint, then it is yours to edit, present and export. */
export default function DemoDeck() {
  const { selected, folder } = useShell()
  const dk = useDeck(!!folder, selected ? problemKeyOf(selected) : '')
  const d = dk.data
  const running = d?.state?.status === 'running'

  if (d?.deck && !running)
    return (
      <DeckBuilder
        // A new draft replaces the editor's copy; edits alone do not.
        key={`${d.state?.startedAt}:${d.state?.status}`}
        initial={d.deck}
        stale={d.stale}
        notice={d.state && d.state.status !== 'done' && d.state.status !== 'cancelled' ? d.state.message : null}
        onRedraft={dk.start}
      />
    )

  const stopped = d?.state && d.state.status !== 'done' && !running ? d.state : null

  return (
    <Page>
      <PageHeader title="Deck" description={DESCRIPTION} />
      <div className="mt-8 flex max-w-[720px] flex-col gap-6">
        {dk.error && (
          <Callout tone="err" icon={AlertTriangle} title="Could not load the deck">
            {dk.error}
          </Callout>
        )}
        {!folder ? (
          <EmptyState icon={Presentation} title="No project open" description="Open a project folder to draft its deck." />
        ) : dk.loading ? (
          <PageSkeleton rows={4} />
        ) : !d ? null : !d.ready ? (
          <EmptyState
            icon={Presentation}
            title="No blueprint to pitch yet"
            description="The deck is written from the blueprint: its pitch, its demo path and the judging plan. Draft the blueprint first."
            action={
              <Link to="/blueprint" className="btn btn-primary btn-sm">
                Open the Blueprint
              </Link>
            }
          />
        ) : running ? (
          <Drafting state={d.state!} onCancel={dk.cancel} />
        ) : (
          <>
            {stopped && stopped.status !== 'cancelled' && (
              <Callout tone={stopped.status === 'failed' ? 'err' : 'warn'} icon={AlertTriangle} title="The deck could not be drafted">
                {stopped.message}
              </Callout>
            )}
            <StartPanel onStart={dk.start} />
          </>
        )}
      </div>
    </Page>
  )
}

const OUTPUTS = [
  { title: 'Slides', detail: '6 to 9, one idea each' },
  { title: 'Demo script', detail: 'What you say, timed to the limit' },
  { title: 'PDF', detail: 'Export once you have edited it' },
]

function StartPanel({ onStart }: { onStart: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      await onStart()
    } catch (e) {
      setErr(errorMessage(e))
      setBusy(false)
    }
  }
  return (
    <div className="max-w-[440px] rounded-lg border border-line bg-surface-1 p-1.5 shadow-hi">
      <div className="px-3.5 pt-3.5">
        <p className="label">next step</p>
        <h3 className="mt-1.5 text-lg font-bold tracking-tight text-balance">Turn the blueprint into a pitch.</h3>
        <p className="mt-1.5 text-sm text-fg-2">Your agent writes the deck around the live demo. It only uses numbers that are in your evidence.</p>
        <ul className="mt-4 border-t border-line">
          {OUTPUTS.map((o) => (
            <li key={o.title} className="flex items-baseline justify-between gap-3 border-b border-line py-2">
              <span className="shrink-0 text-sm font-medium">{o.title}</span>
              <span className="truncate text-right text-xs text-fg-3">{o.detail}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 mb-3 text-xs text-fg-3">
          1 agent call · strongest model · about 1 to 3 min · <TokenEstimate calls={deckCalls()} />
        </p>
      </div>
      <button type="button" className="btn btn-brand h-10 w-full rounded-md" aria-busy={busy || undefined} disabled={busy} onClick={go}>
        {busy ? <LoaderCircle size={16} strokeWidth={2} className="animate-spin" aria-hidden /> : <Presentation size={16} strokeWidth={1.75} aria-hidden />}
        Draft the deck
      </button>
      {err && <p className="px-2 pt-2 pb-1 text-sm text-err">{err}</p>}
    </div>
  )
}

function Drafting({ state, onCancel }: { state: DeckState; onCancel: () => Promise<void> }) {
  const now = useTicker(true)
  const [cancelling, setCancelling] = useState(false)
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6" role="status">
      <div>
        <p className="flex items-center gap-2 text-xs text-fg-3">
          <LoaderCircle size={12} strokeWidth={2} className={cn('animate-spin text-brand')} aria-hidden /> drafting the deck
        </p>
        <p className="mt-1 text-xl font-bold tracking-tight">{formatDuration(now - Date.parse(state.startedAt))}</p>
        <p className="mt-2 max-w-[52ch] text-sm text-fg-2">Your agent is writing the slides and the demo script from the blueprint. Your saved deck, if you have one, stays until this finishes.</p>
      </div>
      <Button
        size="sm"
        icon={Square}
        loading={cancelling}
        onClick={async () => {
          setCancelling(true)
          try {
            await onCancel()
          } finally {
            setCancelling(false)
          }
        }}
      >
        Stop
      </Button>
    </div>
  )
}
