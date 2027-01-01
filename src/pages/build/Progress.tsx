// The Build screen's main view, in the project's own terms: what is being added now, what
// already works, and at each milestone a review with a way to try the app. The tool-by-tool
// feed is the "Live log" (Feed.tsx).

import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, ExternalLink, Flag, LoaderCircle, Play, Square } from 'lucide-react'
import type { Milestone } from '../../../shared/blueprint/schemas'
import type { BuildChange, BuildState, Preview, TryIt } from '../../../shared/build/schemas'
import { Button, Checkbox, DetailsToggle } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { buildApi } from '../../lib/build-api'
import { Row } from './Feed'
import { introOf, isChatting, plainActivity, plainTools, type FeedItem, type View } from './view'

type Props = {
  milestones: Milestone[]
  state: BuildState
  view: View
  /** Messages being answered right now. */
  answering: string[]
  /** The plan's own setup steps, for builds whose agent has not said how to run the app. */
  setup: string[]
  stops: boolean
  onStops: (v: boolean) => void
  busy: boolean
  onContinue: () => void
}

export function Progress(props: Props) {
  const { milestones, state, view, answering } = props
  const chatting = isChatting(view)
  const isDone = (id: string) => state.tasks[id]?.status === 'done'
  const started = milestones.filter((m) => (chatting || state.status !== 'review' || m.id !== state.reviewing) && m.tasks.some((t) => isDone(t.id)))
  const running = state.status === 'running'
  // A change being made shows its progress in the conversation instead.
  const changing = running && state.changes.some((c) => c.status === 'running')

  if (!chatting)
    return (
      <div className="mx-auto flex max-w-[720px] flex-col gap-6">
        <Now {...props} />
        {started.length > 0 && (
          <section>
            <h2 className="mb-3 text-base font-bold">Built so far</h2>
            <BuiltSoFar milestones={started.reverse()} state={state} />
          </section>
        )}
      </div>
    )

  // In order of time: the card sits where the build got to, messages sent since come after it.
  const at = view.feed.findLast((x) => (running ? x.kind === 'task' || x.kind === 'change' : x.kind !== 'user' && x.kind !== 'reply'))?.id ?? 0
  const turns = turnsOf(view.feed)
  const show = (list: Turn[]) => list.map((t) => <TurnView key={t.id} turn={t} {...{ state, view, answering }} />)
  const steps = milestones.flatMap((m) => m.tasks)
  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-5" aria-live="polite">
      {started.length > 0 && (
        <DetailsToggle storageKey="hackmango.build.sofar" label={`Built so far: ${steps.filter((t) => isDone(t.id)).length} of ${steps.length} steps`} hideLabel="Hide what is built so far">
          <BuiltSoFar milestones={started} state={state} />
        </DetailsToggle>
      )}
      {changing ? (
        show(turns)
      ) : (
        <>
          {show(turns.filter((t) => t.id <= at))}
          <Now {...props} />
          {show(turns.filter((t) => t.id > at))}
        </>
      )}
    </div>
  )
}

/* ================================================================ conversation */

type Turn = { id: number; item: FeedItem; /** What happened while a change was made. */ work: FeedItem[] }

/** Messages, answers, changes and (once the conversation has begun) the steps finished in between. */
function turnsOf(feed: FeedItem[]): Turn[] {
  const turns: Turn[] = []
  let change: Turn | null = null
  for (const item of feed) {
    if (item.kind === 'user' || item.kind === 'reply') {
      if (item.ask) turns.push({ id: item.id, item, work: [] })
    } else if (item.kind === 'change') {
      change = { id: item.id, item, work: [] }
      turns.push(change)
    } else if (item.kind === 'task' || item.kind === 'milestone') {
      change = null
    } else if (change) {
      change.work.push(item)
    } else if (item.kind === 'result' && turns.length) {
      turns.push({ id: item.id, item, work: [] })
    }
  }
  return turns
}

function TurnView({ turn, state, view, answering }: { turn: Turn } & Pick<Props, 'state' | 'view' | 'answering'>) {
  const { item } = turn
  if (item.kind === 'change') return <ChangeWork turn={turn} text={item.text} change={state.changes.find((c) => c.id === item.code)} last={view.feed.findLast((x) => x.kind === 'change') === item} view={view} />
  if (item.kind === 'result') return <Outcome ok={item.status === 'done'} text={state.tasks[item.code]?.userSummary || item.summary} />
  // Once the change has started, its own block says what it is.
  const begun = item.kind === 'reply' && view.feed.some((x) => x.kind === 'change' && x.id > item.id && x.text === item.change)
  return (
    <ul>
      <Row item={begun ? { ...item, change: null } : item} live={false} pending={item.kind === 'user' && !!item.ask && answering.includes(item.ask)} onOpen={() => {}} />
    </ul>
  )
}

/** A change as it is made: what Mango says, what it does in plain words, and how it ended. */
function ChangeWork({ turn, text, change, last, view }: { turn: Turn; text: string; change: BuildChange | undefined; last: boolean; view: View }) {
  const live = last && change?.status === 'running'
  // Tool calls between two messages become one line.
  const parts: (FeedItem | FeedItem[])[] = []
  for (const x of turn.work) {
    const prev = parts.at(-1)
    if (x.kind !== 'tool') parts.push(x)
    else if (Array.isArray(prev)) prev.push(x)
    else parts.push([x])
  }
  return (
    <section className="flex flex-col gap-2.5 border-l-2 border-brand/40 pl-4 text-sm" aria-label={`Change: ${text}`}>
      <p className="font-semibold">{text}</p>
      {parts.map((p) => {
        if (Array.isArray(p)) {
          const done = plainTools(p)
          return done && <p key={p[0].id} className="text-xs text-fg-3">{done}</p>
        }
        if (p.kind === 'say') return <p key={p.id} className="whitespace-pre-wrap">{p.text.slice(0, p.shown)}</p>
        if (p.kind === 'result') return <Outcome key={p.id} ok={p.status === 'done'} text={(last && change?.summary) || p.summary} />
        if (p.kind === 'check' && p.check.pass !== true)
          return (
            <p key={p.id} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2 text-fg-2">
              <AlertTriangle size={14} strokeWidth={2} className="mt-0.5 text-warn" aria-hidden />
              <span>
                Check this yourself: {p.check.text}
                {p.check.note && <span className="block text-xs text-fg-3">{p.check.note}</span>}
              </span>
            </p>
          )
        return null
      })}
      {live && <Activity view={view} />}
    </section>
  )
}

function Outcome({ ok, text }: { ok: boolean; text: string }) {
  return (
    <p className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2 text-sm">
      {ok ? <Check size={14} strokeWidth={2.5} className="mt-0.5 text-ok" aria-label="done" /> : <AlertTriangle size={14} strokeWidth={2} className="mt-0.5 text-err" aria-label="not done" />}
      <span className="font-medium">{ok ? text : `Not done: ${text}`}</span>
    </p>
  )
}

/* ================================================================ where the build is */

/** The one card that says where the build is: a step being built, a review, a stop, or the finish. */
function Now({ milestones, state, view, setup, stops, onStops, busy, onContinue }: Props) {
  const isDone = (id: string) => state.tasks[id]?.status === 'done'
  const all = milestones.flatMap((m) => m.tasks.map((t) => ({ m, t })))
  const now = all.find(({ t }) => t.id === state.currentTask && !isDone(t.id)) ?? all.find(({ t }) => !isDone(t.id))
  const reviewing = state.status === 'review' ? milestones.find((m) => m.id === state.reviewing) : undefined
  if (reviewing) return <Review m={reviewing} next={now?.m} {...{ milestones, state, setup, stops, onStops, busy, onContinue }} />

  const running = state.status === 'running'
  const waiting = state.status === 'paused' ? state.changes.find((c) => c.status === 'pending') : undefined
  const intro = now && running ? introOf(view, now.t.id) : null
  return (
    <section className="card p-6">
      {waiting ? (
        <>
          <p className="label">Your change is waiting</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-balance">{waiting.text}</h2>
          {state.message && <p className="mt-2 text-sm text-fg-2">{state.message}</p>}
        </>
      ) : state.status === 'done' || !now ? (
        <>
          <p className="label">Finished</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">{state.changes.length ? 'Your app is ready to try again' : 'Everything in the plan is built'}</h2>
          <p className="mt-2 text-base text-fg-2">If something is wrong or you want it different, write it below and Mango changes it.</p>
        </>
      ) : (
        <>
          <p className="label">
            {running ? 'Now building' : state.status === 'failed' ? 'Stuck on' : 'Paused at'} · step {all.indexOf(now) + 1} of {all.length}
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-balance">{now.t.title}</h2>
          {intro && <p className="mt-2 line-clamp-4 text-base text-fg-2">{intro}</p>}
          {running ? <Activity view={view} /> : state.message && <p className="mt-2 text-sm text-fg-2">{state.message}</p>}
          <p className="mt-4 border-t border-line pt-4 text-sm text-fg-2">
            <span className="font-semibold text-fg">When “{now.m.name}” is finished:</span> {now.m.demoable}
          </p>
        </>
      )}
      {!running && all.some(({ t }) => isDone(t.id)) && <TryOut tryIt={state.tryIt} setup={setup} />}
    </section>
  )
}

function BuiltSoFar({ milestones, state }: { milestones: Milestone[]; state: BuildState }) {
  return (
    <div className="flex flex-col gap-5">
      {milestones.map((m) => (
        <div key={m.id}>
          <p className="text-sm font-semibold text-fg-2">
            {m.name}
            <span className="ml-2 font-normal text-fg-3">
              {m.tasks.filter((t) => state.tasks[t.id]?.status === 'done').length} of {m.tasks.length} steps
            </span>
          </p>
          <Built m={m} state={state} />
        </div>
      ))}
    </div>
  )
}

function Activity({ view }: { view: View }) {
  return (
    <p className="mt-3 flex items-center gap-2 text-sm font-medium first:mt-0" role="status">
      <LoaderCircle size={14} strokeWidth={2.25} className="animate-spin text-brand" aria-hidden /> {plainActivity(view)}
    </p>
  )
}

/** The finished steps of a milestone, one plain sentence each. */
function Built({ m, state }: { m: Milestone; state: BuildState }) {
  return (
    <ul className="mt-2 flex flex-col gap-2">
      {m.tasks.map((t) => {
        const s = state.tasks[t.id]
        if (s?.status !== 'done') return null
        return (
          <li key={t.id} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2 text-sm">
            <Check size={14} strokeWidth={2.5} className="mt-0.5 text-ok" aria-hidden />
            <span>{s.userSummary || s.summary || t.title}</span>
          </li>
        )
      })}
    </ul>
  )
}

function Review({ m, next, milestones, state, setup, stops, onStops, busy, onContinue }: Omit<Props, 'view' | 'answering'> & { m: Milestone; next: Milestone | undefined }) {
  const checks = m.tasks.flatMap((t) => state.tasks[t.id]?.checks ?? [])
  const passed = checks.filter((c) => c.pass === true)
  const open = checks.filter((c) => c.pass !== true)
  return (
    <section className="card border-brand/40 p-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-brand">
        <Flag size={14} strokeWidth={2} aria-hidden /> Milestone {milestones.indexOf(m) + 1} of {milestones.length} is ready for your review
      </p>
      <h2 className="mt-1 text-xl font-bold tracking-tight text-balance">{m.name}</h2>
      <p className="mt-2 text-base text-fg-2">{m.demoable}</p>

      <TryOut tryIt={state.tryIt} setup={setup} />

      <h3 className="mt-6 text-sm font-bold">What was added</h3>
      <Built m={m} state={state} />

      {open.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-bold">Worth checking yourself</h3>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {open.map((c, i) => (
              <li key={i} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2">
                <AlertTriangle size={14} strokeWidth={2} className="mt-0.5 text-warn" aria-label={c.pass === false ? 'failed' : 'not checked'} />
                <span>
                  {c.text}
                  {c.note && <span className="block text-xs text-fg-3">{c.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {passed.length > 0 && (
        <div className="mt-4">
          <DetailsToggle storageKey="hackmango.build.checks" label={`${passed.length} of ${checks.length} of Mango's own checks passed`} hideLabel="Hide the checks">
            <ul className="flex flex-col gap-1.5 text-sm text-fg-2">
              {passed.map((c, i) => (
                <li key={i} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-2" title={c.note || undefined}>
                  <Check size={13} strokeWidth={2.5} className="mt-0.5 text-ok" aria-hidden /> {c.text}
                </li>
              ))}
            </ul>
          </DetailsToggle>
        </div>
      )}

      <div className="mt-6 border-t border-line pt-5">
        {next && (
          <p className="text-sm text-fg-2">
            <span className="font-semibold text-fg">Next, {next.name}:</span> {next.demoable}
          </p>
        )}
        <p className="mt-2 text-sm text-fg-2">Something wrong, or want it different? Write it below. Mango does it now, then you come back to this review.</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button variant="primary" icon={ArrowRight} loading={busy} onClick={onContinue}>
            Continue building
          </Button>
          <Checkbox checked={stops} onChange={onStops} className="text-sm">
            Stop again after the next milestone
          </Checkbox>
        </div>
      </div>
    </section>
  )
}

/** Starts the app as built so far and says what to do in it. */
function TryOut({ tryIt, setup }: { tryIt: TryIt | null; setup: string[] }) {
  const [app, setApp] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const status = app?.status ?? null

  useEffect(() => {
    let closed = false
    const load = () =>
      buildApi
        .preview()
        .then((r) => !closed && setApp(r.preview))
        .catch(() => {})
    void load()
    if (status !== 'starting' && status !== 'ready') return () => void (closed = true)
    const id = window.setInterval(load, status === 'starting' ? 1000 : 5000)
    return () => {
      closed = true
      window.clearInterval(id)
    }
  }, [status])

  const act = async (fn: () => Promise<{ preview: Preview | null }>) => {
    setBusy(true)
    setErr(null)
    try {
      setApp((await fn()).preview)
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-5 rounded-md border border-line bg-surface-2/60 p-4">
      <h3 className="text-sm font-bold">Try it yourself</h3>
      {!tryIt ? (
        <>
          <p className="mt-1 text-sm text-fg-2">Mango has not said how to start the app yet. These are the plan's setup steps:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {setup.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </>
      ) : (
        <>
          {tryIt.steps.length > 0 && (
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {tryIt.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          )}
          {tryIt.command && tryIt.url && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {status === 'ready' ? (
                <a href={app!.url} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm">
                  <ExternalLink size={14} strokeWidth={2} aria-hidden /> Open the app
                </a>
              ) : (
                <Button size="sm" variant="primary" icon={Play} loading={busy || status === 'starting'} onClick={() => act(buildApi.startPreview)}>
                  {status === 'starting' ? 'Starting…' : status === 'failed' ? 'Try again' : 'Start the app'}
                </Button>
              )}
              {(status === 'ready' || status === 'starting') && (
                <Button size="sm" variant="ghost" icon={Square} disabled={busy} onClick={() => act(buildApi.stopPreview)}>
                  Stop the app
                </Button>
              )}
            </div>
          )}
          {tryIt.command && (
            <p className="mt-2 text-xs break-words text-fg-3">
              Runs <span className="font-mono">{tryIt.command}</span> in your project folder
            </p>
          )}
          {status === 'failed' && (
            <div className="mt-3 text-sm" role="alert">
              <p className="text-err">The app stopped or did not start. Paste this into the box below and Mango can fix it.</p>
              {app!.output.trim() && <pre className="mt-2 max-h-40 overflow-auto rounded-sm bg-bg p-2 font-mono text-xs whitespace-pre-wrap">{app!.output.trim()}</pre>}
            </div>
          )}
        </>
      )}
      {err && <p className="mt-2 text-sm text-err">{err}</p>}
    </div>
  )
}
