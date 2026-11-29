// The "before" and "during" states: the start panel, the live drafting view,
// and the stopped/failed notice with continue / start over.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, DraftingCompass, LoaderCircle, RotateCcw, Square } from 'lucide-react'
import { BLUEPRINT_STEPS, type BlueprintState, type BlueprintStepState } from '../../../shared/blueprint/schemas'
import { Button, Callout, SectionTitle } from '../../components/ui'
import { cn } from '../../lib/cn'
import { formatDuration, useTicker } from '../../lib/finder-api'

/* ---------------------------------------------------------------- start panel */

export function StartPanel({ onStart, stale, hours }: { onStart: () => Promise<void>; stale: boolean; hours: number }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    setErr(null)
    try {
      await onStart()
    } catch (e) {
      setErr((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="rounded-md border border-line-strong bg-surface-1 p-5">
      <p className="label">next step</p>
      <h3 className="mt-2 text-base font-medium">{stale ? 'Draft a blueprint for this problem' : 'Turn this problem into a plan'}</h3>
      <p className="mt-1 text-sm text-fg-2">
        {stale
          ? 'Your saved blueprint was for the problem you chose before. Draft a new one for this problem.'
          : `Your agent decides how you win with it, then breaks ${hours} hours of building into milestones and tasks a coding agent can follow.`}
      </p>
      <ol className="mt-5 flex flex-col border-t border-line">
        {BLUEPRINT_STEPS.map((s, i) => (
          <li key={s.id} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-2 border-b border-line py-2.5">
            <span className="text-xs leading-5 text-fg-3">{String(i + 1).padStart(2, '0')}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{s.label}</span>
              <span className="block text-xs text-fg-3">{s.detail}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-fg-3">2 agent calls on your strongest model · usually 3 to 8 minutes · uses your agent quota</p>
      <Button variant="primary" icon={DraftingCompass} className="mt-4 w-full justify-center" loading={busy} onClick={go}>
        Draft the blueprint
      </Button>
      {err && <p className="mt-2 text-sm text-err">{err}</p>}
    </div>
  )
}

/* ---------------------------------------------------------------- live drafting */

function StepIcon({ status }: { status: BlueprintStepState['status'] }) {
  if (status === 'done')
    return (
      <span className="grid size-4 place-items-center rounded-full bg-fg-2 text-bg" aria-hidden>
        <Check size={10} strokeWidth={3.5} />
      </span>
    )
  if (status === 'running') return <LoaderCircle size={16} strokeWidth={2} className="animate-spin text-accent" aria-hidden />
  if (status === 'failed') return <AlertTriangle size={16} strokeWidth={1.75} className="text-err" aria-hidden />
  return <span className="size-4 rounded-full border border-dashed border-fg-3" aria-hidden />
}

const stepTime = (s: BlueprintStepState, now: number) => {
  if (!s.startedAt) return null
  const end = s.finishedAt ? Date.parse(s.finishedAt) : now
  return formatDuration(end - Date.parse(s.startedAt))
}

export function DraftingView({ state, onCancel }: { state: BlueprintState; onCancel: () => Promise<void> }) {
  const live = state.status === 'running'
  const now = useTicker(live)
  const [cancelling, setCancelling] = useState(false)
  const feedEnd = useRef<HTMLLIElement>(null)

  useEffect(() => {
    const box = feedEnd.current?.parentElement
    if (box) box.scrollTop = box.scrollHeight
  }, [state.activity.length])

  const elapsed = state.startedAt ? formatDuration((state.finishedAt && !live ? Date.parse(state.finishedAt) : now) - Date.parse(state.startedAt)) : '0s'

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-fg-3">drafting the blueprint</p>
          <p className="mt-1 text-xl font-bold tracking-tight">{elapsed}</p>
        </div>
        {live && (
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
        )}
      </div>

      <ol className="mt-6 border-t border-line">
        {BLUEPRINT_STEPS.map((s) => {
          const st = state.steps[s.id]
          return (
            <li key={s.id} className="grid grid-cols-[28px_minmax(0,1fr)_80px] items-center gap-x-3 border-b border-line py-3.5">
              <StepIcon status={st.status} />
              <span className="min-w-0">
                <span className={cn('block text-sm font-medium', st.status === 'pending' && 'text-fg-3')}>{s.label}</span>
                <span className="block truncate text-xs text-fg-3">{s.detail}</span>
              </span>
              <span className="text-right text-xs text-fg-3">{stepTime(st, now) ?? ''}</span>
            </li>
          )
        })}
      </ol>

      <section className="mt-8" aria-labelledby="bp-feed-h">
        <SectionTitle meta={live ? 'live' : `${state.agentCalls} agent calls`}>
          <span id="bp-feed-h">Activity</span>
        </SectionTitle>
        <ol className="max-h-60 overflow-y-auto border-t border-line py-2" aria-live="polite">
          {state.activity.length === 0 && <li className="py-1 text-sm text-fg-3">{live ? 'Your agent is reading the problem and its evidence.' : 'No activity recorded.'}</li>}
          {state.activity.map((a, i) => (
            <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 py-0.5 text-sm">
              <span className="font-mono text-xs leading-5 text-fg-3">{new Date(a.at).toLocaleTimeString('en-GB')}</span>
              <span className="min-w-0 truncate text-fg-2">
                {a.tool}
                <span className="ml-2 font-mono text-xs text-fg-3">{a.summary}</span>
              </span>
            </li>
          ))}
          <li ref={feedEnd} aria-hidden />
        </ol>
      </section>
    </div>
  )
}

/* ---------------------------------------------------------------- stopped / failed */

export function StoppedNotice({ state, onContinue, onRestart }: { state: BlueprintState; onContinue: () => Promise<void>; onRestart: () => Promise<void> }) {
  const [busy, setBusy] = useState<'continue' | 'restart' | null>(null)
  const run = (which: 'continue' | 'restart', fn: () => Promise<void>) => async () => {
    setBusy(which)
    try {
      await fn()
    } finally {
      setBusy(null)
    }
  }
  const failed = state.status === 'failed'
  const strategyKept = state.steps.strategy.status === 'done'
  return (
    <Callout
      tone={failed ? 'err' : 'warn'}
      icon={AlertTriangle}
      title={failed ? 'The blueprint could not be finished' : state.status === 'cancelled' ? 'Drafting stopped' : 'Drafting paused'}
      action={
        <div className="flex gap-2">
          <Button size="sm" variant="primary" loading={busy === 'continue'} disabled={!!busy} onClick={run('continue', onContinue)}>
            {strategyKept ? 'Continue with the plan' : 'Try again'}
          </Button>
          {strategyKept && (
            <Button size="sm" icon={RotateCcw} loading={busy === 'restart'} disabled={!!busy} onClick={run('restart', onRestart)}>
              Start over
            </Button>
          )}
        </div>
      }
    >
      {state.message}
      {strategyKept && ' The strategy is saved; continuing only redrafts the build plan.'}
    </Callout>
  )
}
