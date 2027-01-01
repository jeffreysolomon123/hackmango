import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, CircleSlash, FastForward, Square, X } from 'lucide-react'
import { STAGE_IDS, type EvidenceItem, type RunMeta, type StageId, type StageStatus } from '../../../shared/finder/schemas'
import { estimatePlan } from '../../../shared/finder/plan'
import { finderCalls } from '../../../shared/tokens'
import { Button, SectionTitle, StatusDot, TokenEstimate } from '../../components/ui'
import { cn } from '../../lib/cn'
import { formatDuration, useTicker, type LoggedEvent } from '../../lib/finder-api'
import { EvidenceDrawer, EvidenceRow } from './evidence'
import { STAGE_LABEL } from './labels'

function StageMarker({ status }: { status: StageStatus }) {
  if (status === 'done') return <span className="grid size-4 place-items-center rounded-full bg-ok text-bg"><Check size={10} strokeWidth={3.5} aria-hidden /></span>
  if (status === 'running')
    return (
      <span className="grid size-4 place-items-center rounded-full border-2 border-accent" aria-hidden>
        <span className="size-1.5 rounded-full bg-accent" />
      </span>
    )
  if (status === 'failed') return <span className="grid size-4 place-items-center rounded-full bg-err text-bg"><X size={10} strokeWidth={3.5} aria-hidden /></span>
  if (status === 'interrupted') return <span className="grid size-4 place-items-center rounded-full border-2 border-warn" aria-hidden />
  if (status === 'skipped') return <CircleSlash size={16} strokeWidth={1.75} className="text-fg-3" aria-hidden />
  return <span className="size-4 rounded-full border border-dashed border-fg-3" aria-hidden />
}

/** Turns the event log into short, human feed lines. Evidence has its own panel. */
function feedLine(e: LoggedEvent): { text: string; mono?: string; tone?: 'err' | 'warn' | 'muted' } | null {
  const ev = e.event
  switch (ev.type) {
    case 'run_started':
      return { text: 'Run started', tone: 'muted' }
    case 'stage_started':
      return { text: STAGE_LABEL[ev.stage] }
    case 'agent_event':
      return { text: ev.tool, mono: ev.summary, tone: 'muted' }
    case 'candidate_found':
      return { text: `Candidate: ${ev.title}` }
    case 'stage_done':
      return { text: `${STAGE_LABEL[ev.stage]}: ${ev.status}`, tone: 'muted' }
    case 'gate_waiting':
      return { text: 'Waiting for you to check the hackathon details', tone: 'warn' }
    case 'error':
      return { text: ev.message, tone: ev.recoverable ? 'warn' : 'err' }
    case 'run_interrupted':
      return { text: ev.reason, tone: 'warn' }
    case 'run_failed':
      return { text: ev.message, tone: 'err' }
    case 'run_finishing':
      return { text: 'Finishing with what was found so far', tone: 'warn' }
    case 'run_cancelled':
      return { text: 'Cancelled', tone: 'warn' }
    case 'run_done':
      return { text: 'Done' }
    default:
      return null
  }
}

export function RunView({ run, events, onCancel, onFinish }: { run: RunMeta; events: LoggedEvent[]; onCancel: () => Promise<void>; onFinish: () => Promise<void> }) {
  const live = run.status === 'running'
  const now = useTicker(live)
  const [cancelling, setCancelling] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [open, setOpen] = useState<EvidenceItem | null>(null)
  const feedEnd = useRef<HTMLLIElement>(null)

  // Elapsed time of the current execution: from the last run_started event.
  const startedAt = useMemo(() => {
    const last = [...events].reverse().find((e) => e.event.type === 'run_started')
    return last ? Date.parse(last.event.at) : Date.parse(run.createdAt)
  }, [events, run.createdAt])
  const endedAt = useMemo(() => {
    if (live) return now
    const end = [...events].reverse().find((e) => /^run_(done|failed|cancelled|interrupted)$/.test(e.event.type) || e.event.type === 'gate_waiting')
    return end ? Date.parse(end.event.at) : now
  }, [events, live, now])

  const evidence = useMemo(() => {
    const byId = new Map<string, EvidenceItem>()
    for (const e of events) if (e.event.type === 'evidence_found') byId.set(e.event.item.id, e.event.item)
    return [...byId.values()]
  }, [events])
  const candidates = events.filter((e) => e.event.type === 'candidate_found').length
  const feed = events.map((e) => ({ line: e.line, at: e.event.at, ...feedLine(e) })).filter((x) => x.text).slice(-200)
  const withWorkaround = evidence.filter((e) => e.workaround).length

  // Keep the feed pinned to its newest line by scrolling the feed box only,
  // never the page (scrollIntoView would drag the whole page down).
  useEffect(() => {
    const box = feedEnd.current?.parentElement
    if (box) box.scrollTop = box.scrollHeight
  }, [feed.length])

  const current = STAGE_IDS.find((s) => run.stages[s].status === 'running')
  // Projected tokens for the stages that have not finished yet.
  const left = finderCalls(
    estimatePlan(run.mode, run.depth, { hasContextSource: !!(run.inputs.hackathonUrl || run.inputs.hackathonText?.trim()) }).stages.filter(
      (s) => run.stages[s.stage].status !== 'done' && run.stages[s.stage].status !== 'skipped',
    ),
  )

  return (
    <div className="mt-8">
      {/* status strip */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line pb-4">
        <span className="flex items-center gap-2 text-sm font-medium">
          <StatusDot tone={live ? 'accent' : run.status === 'done' ? 'ok' : run.status === 'failed' ? 'err' : 'warn'} />
          {live ? (current ? STAGE_LABEL[current] : 'Starting') : run.status}
        </span>
        <span className="text-sm text-fg-2">
          <span className="font-bold text-fg">{formatDuration(endedAt - startedAt)}</span> elapsed
        </span>
        <span className="text-sm text-fg-2">
          <span className="font-bold text-fg">{run.agentCalls}</span> agent calls
        </span>
        {run.status !== 'done' && <TokenEstimate calls={left} suffix=" left" className="text-sm" />}
        <span className="text-sm text-fg-2">
          <span className="font-bold text-fg">{evidence.length}</span> evidence · <span className="font-bold text-fg">{candidates}</span> candidates
        </span>
        <div className="flex-1" />
        {live && run.finishEarly && <span className="text-sm text-fg-2">Finishing with what was found…</span>}
        {live && !run.finishEarly && evidence.length > 0 && current !== 'finalize' && (
          <Button
            size="sm"
            icon={FastForward}
            loading={finishing}
            title="Stops the research now and builds your results from what was found so far"
            onClick={async () => {
              setFinishing(true)
              try {
                await onFinish()
              } finally {
                setFinishing(false)
              }
            }}
          >
            Finish with what I have
          </Button>
        )}
        {live && (
          <Button
            size="sm"
            variant="danger"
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
            Cancel
          </Button>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* stage rail */}
        <ol aria-label="Stages" className="flex flex-col">
          {STAGE_IDS.map((s: StageId, i) => {
            const st = run.stages[s]
            const dur = st.startedAt && st.finishedAt ? formatDuration(Date.parse(st.finishedAt) - Date.parse(st.startedAt)) : null
            return (
              <li key={s} className={cn('flex items-start gap-3 py-2', st.status === 'pending' && 'text-fg-3')}>
                <span className="mt-0.5">
                  <StageMarker status={st.status} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', st.status === 'running' ? 'font-medium text-fg' : st.status === 'pending' ? '' : 'text-fg-2')}>
                    <span className="mr-1.5 text-xs text-fg-3">{String(i + 1).padStart(2, '0')}</span>
                    {STAGE_LABEL[s]}
                  </span>
                  <span className="block text-xs text-fg-3">
                    {st.status === 'running' && st.progress ? `${st.progress.done} of ${st.progress.total}` : st.status === 'failed' || st.status === 'interrupted' ? st.status : dur ?? (st.status === 'skipped' ? 'skipped' : '')}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>

        <div className="flex min-w-0 flex-col gap-8">
          {/* evidence stream: the focal panel */}
          <section aria-labelledby="ev-h">
            <SectionTitle meta={evidence.length ? `${withWorkaround} with a workaround · click for details` : undefined}>
              <span id="ev-h">Evidence</span>
            </SectionTitle>
            {evidence.length ? (
              <ul className="max-h-105 overflow-y-auto border-t border-line" aria-live="polite">
                {evidence.map((item) => (
                  <EvidenceRow key={item.id} item={item} onOpen={setOpen} />
                ))}
              </ul>
            ) : (
              <p className="border-t border-line py-6 text-sm text-fg-3">
                {run.twist
                  ? 'This twist reuses the evidence the original run found; no new research is needed.'
                  : live
                    ? 'Evidence appears here as the lenses find it.'
                    : 'No evidence yet.'}
              </p>
            )}
          </section>

          {/* live feed */}
          <section aria-labelledby="feed-h">
            <SectionTitle meta={live ? 'live' : undefined}>
              <span id="feed-h">Activity</span>
            </SectionTitle>
            <ol className="max-h-60 overflow-y-auto border-t border-line py-2" aria-live="polite">
              {feed.map((f) => (
                <li key={f.line} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 py-0.5 text-sm">
                  <span className="font-mono text-xs leading-5 text-fg-3">{new Date(f.at).toLocaleTimeString('en-GB')}</span>
                  <span className={cn('min-w-0 truncate', f.tone === 'err' ? 'text-err' : f.tone === 'warn' ? 'text-warn' : f.tone === 'muted' ? 'text-fg-2' : 'text-fg')}>
                    {f.tone === 'err' && <AlertTriangle size={12} strokeWidth={1.75} className="mr-1.5 inline" aria-hidden />}
                    {f.text}
                    {f.mono && <span className="ml-2 font-mono text-xs text-fg-3">{f.mono}</span>}
                  </span>
                </li>
              ))}
              <li ref={feedEnd} aria-hidden />
            </ol>
          </section>
        </div>
      </div>

      <EvidenceDrawer item={open} onClose={() => setOpen(null)} />
    </div>
  )
}
