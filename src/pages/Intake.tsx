import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, Check, CircleCheck, FileSearch, Link2, Pencil, Plus, Square, Trash2, X } from 'lucide-react'
import type { HackathonContext } from '../../shared/finder/schemas'
import type { IntakeState } from '../../shared/intake/schemas'
import { useShell } from '../components/shell/shell-context'
import { Button, Callout, EmptyState, Input, Page, PageHeader, SectionTitle, Skeleton, Stepper, Textarea, Truncate } from '../components/ui'
import { cn } from '../lib/cn'
import { formatDuration, useTicker } from '../lib/finder-api'
import { useIntake } from '../lib/intake-api'

/* ================================================================ page */

export default function Intake() {
  const { folder, openFolderModal, refreshHackathon } = useShell()
  const intake = useIntake(!!folder, folder?.path ?? '')
  const d = intake.data
  const running = d?.state?.status === 'running'

  // What to show: the latest parse if there is one, otherwise the confirmed details.
  const shown = d?.parsed ?? d?.confirmed ?? null
  const isConfirmed = !!(shown && d?.confirmed && JSON.stringify(shown) === JSON.stringify(d.confirmed))

  const steps = [
    { label: 'Paste link', status: shown || running ? 'done' : 'current' },
    { label: 'Review details', status: isConfirmed ? 'done' : shown ? 'current' : 'locked' },
    { label: 'Find a problem', status: isConfirmed ? 'current' : 'locked' },
  ] as const

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 01"
        title="Intake"
        description="Paste the hackathon's page. Your agent reads it once, you check the details, and every later step is scored against them."
        actions={<Stepper steps={[...steps]} />}
      />

      {!folder ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={FileSearch}
            title="Open a project folder first"
            description="hackmate saves the hackathon details inside your project folder, so it needs one open."
            action={
              <Button size="sm" variant="primary" onClick={openFolderModal}>
                Open a folder
              </Button>
            }
          />
        </div>
      ) : intake.loading ? (
        <div className="mt-8 flex max-w-[880px] flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-4 w-80" />
        </div>
      ) : (
        <>
          <SourceForm
            key={d?.state?.startedAt ?? d?.confirmed?.url ?? 'new'}
            initialUrl={d?.state?.source.url ?? d?.confirmed?.url ?? ''}
            initialText={d?.state?.source.text ?? ''}
            running={running}
            hasResult={!!shown}
            onParse={intake.parse}
          />
          <StatusLine state={d?.state ?? null} />

          {intake.error && (
            <div className="mt-6 max-w-[880px]">
              <Callout tone="err" icon={AlertTriangle} title="Could not reach the hackmate server">
                {intake.error}
              </Callout>
            </div>
          )}

          {running && d?.state ? (
            <Reading state={d.state} onCancel={intake.cancel} />
          ) : (
            <>
              {d?.state?.status === 'done' && d.state.message && (
                <div className="mt-6 max-w-[880px]">
                  <Callout tone="warn" icon={AlertTriangle} title="The site would not let hackmate read it">
                    {d.state.message}
                  </Callout>
                </div>
              )}
              {d?.state && (d.state.status === 'failed' || d.state.status === 'interrupted') && (
                <div className="mt-6 max-w-[880px]">
                  <Callout tone="err" icon={AlertTriangle} title="The page could not be read">
                    {d.state.message}
                  </Callout>
                </div>
              )}
              {shown ? (
                <Details
                  key={JSON.stringify(shown)}
                  initial={shown}
                  confirmed={isConfirmed}
                  onConfirm={async (c) => {
                    await intake.confirm(c)
                    await refreshHackathon()
                  }}
                />
              ) : (
                <div className="mt-10 max-w-[720px]">
                  <EmptyState
                    icon={FileSearch}
                    title="No hackathon read yet"
                    description="Paste the hackathon's page link above (Devpost, Devfolio, its own site) and press Parse. If the site blocks bots, paste the page text instead. Usually takes about a minute."
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </Page>
  )
}

/* ================================================================ source form */

function SourceForm({
  initialUrl,
  initialText,
  running,
  hasResult,
  onParse,
}: {
  initialUrl: string
  initialText: string
  running: boolean
  hasResult: boolean
  onParse: (src: { url: string | null; text: string | null }) => Promise<void>
}) {
  const [url, setUrl] = useState(initialUrl)
  const [text, setText] = useState(initialText)
  const [showPaste, setShowPaste] = useState(!!initialText)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const u = url.trim()
    const t = showPaste ? text.trim() : ''
    if (!u && !t) return setErr('Paste a link, or the page text.')
    if (u && !/^https?:\/\/\S+\.\S+/.test(u)) return setErr('That does not look like a web address. It should start with https://')
    setErr(null)
    setBusy(true)
    try {
      await onParse({ url: u || null, text: t || null })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 max-w-[880px]">
      <div className="flex items-center gap-2">
        <Input
          icon={Link2}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://devpost.com/…  or the hackathon's own site"
          aria-label="Hackathon page link"
          className="h-10 text-base"
          disabled={running}
        />
        <Button variant="primary" type="submit" loading={busy || running} disabled={running} className="h-10 px-5">
          {running ? 'Reading' : hasResult ? 'Parse again' : 'Parse'}
        </Button>
      </div>
      {showPaste ? (
        <div className="mt-3">
          <Textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the rules, judging criteria, prizes and deadline (used instead of, or together with, the link)"
            aria-label="Pasted hackathon page text"
            disabled={running}
          />
          <button type="button" className="mt-1 text-xs text-fg-3 underline underline-offset-4 hover:text-fg-2" onClick={() => (setShowPaste(false), setText(''))}>
            Remove pasted text
          </button>
        </div>
      ) : (
        <button type="button" className="mt-2 text-xs text-fg-3 underline underline-offset-4 hover:text-fg-2" onClick={() => setShowPaste(true)}>
          Site blocks bots or needs a login? Paste the page text instead
        </button>
      )}
      {err && <p className="mt-2 text-sm text-err">{err}</p>}
    </form>
  )
}

function StatusLine({ state }: { state: IntakeState | null }) {
  if (!state || state.status !== 'done' || !state.finishedAt) return null
  const pages = state.activity.filter((a) => a.tool === 'WebFetch').length
  return (
    <p className="mt-3 text-xs text-fg-3">
      Read at {new Date(state.finishedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
      {pages > 0 && ` · ${pages} ${pages === 1 ? 'page' : 'pages'} fetched`}
      {state.source.text && ' · from pasted text'} · edit anything that looks wrong
    </p>
  )
}

/* ================================================================ reading (live) */

function Reading({ state, onCancel }: { state: IntakeState; onCancel: () => Promise<void> }) {
  const now = useTicker(true)
  const [stopping, setStopping] = useState(false)
  return (
    <div className="mt-10 grid max-w-[880px] grid-cols-1 gap-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs text-fg-3">your agent is reading the page</p>
          <p className="mt-1 text-xl font-bold tracking-tight">{formatDuration(now - Date.parse(state.startedAt))}</p>
        </div>
        <Button
          size="sm"
          icon={Square}
          loading={stopping}
          onClick={async () => {
            setStopping(true)
            try {
              await onCancel()
            } finally {
              setStopping(false)
            }
          }}
        >
          Stop
        </Button>
      </div>
      <section>
        <SectionTitle meta="live">Activity</SectionTitle>
        <ol className="border-t border-line py-2" aria-live="polite">
          {state.activity.length === 0 && <li className="py-1 text-sm text-fg-3">Starting…</li>}
          {state.activity.map((a, i) => (
            <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] gap-x-3 py-0.5 text-sm">
              <span className="font-mono text-xs leading-5 text-fg-3">{new Date(a.at).toLocaleTimeString('en-GB')}</span>
              <span className="min-w-0 truncate text-fg-2">
                {a.tool}
                <span className="ml-2 font-mono text-xs text-fg-3">{a.summary}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      <div className="flex flex-col gap-3" aria-hidden>
        <Skeleton className="h-6 w-80" />
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </div>
  )
}

/* ================================================================ details (editable) */

type Ctx = HackathonContext

function Details({ initial, confirmed, onConfirm }: { initial: Ctx; confirmed: boolean; onConfirm: (c: Ctx) => Promise<void> }) {
  const [ctx, setCtx] = useState<Ctx>(initial)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const dirty = JSON.stringify(ctx) !== JSON.stringify(initial)
  const set = <K extends keyof Ctx>(k: K, v: Ctx[K]) => setCtx((c) => ({ ...c, [k]: v }))

  const weights = ctx.judgingCriteria.map((c) => c.weight)
  const known = weights.filter((w): w is number => w !== null)
  const total = known.reduce((a, b) => a + b, 0)

  async function confirm() {
    setSaving(true)
    setErr(null)
    try {
      await onConfirm(ctx)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const lowConfidence = ctx.confidence < 0.6
  return (
    <div className="mt-8">
      {/* the one decision on this page */}
      {confirmed && !dirty ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line py-3">
          <span className="flex items-center gap-2 text-sm">
            <CircleCheck size={16} strokeWidth={1.75} className="text-ok" aria-hidden />
            Confirmed. The Finder and Blueprint use these details.
          </span>
          <Link to="/finder" className="btn btn-primary btn-sm">
            Find a problem
          </Link>
        </div>
      ) : (
        <Callout
          tone={lowConfidence || ctx.missingFields.length ? 'warn' : 'neutral'}
          icon={lowConfidence || ctx.missingFields.length ? AlertTriangle : Check}
          title={dirty && confirmed ? 'You have unsaved changes' : 'Check these details, then confirm'}
          action={
            <Button size="sm" variant="primary" icon={Check} loading={saving} onClick={confirm}>
              {confirmed ? 'Save changes' : 'Looks right, confirm'}
            </Button>
          }
        >
          {ctx.missingFields.length > 0 ? `Not found on the page: ${ctx.missingFields.join(', ')}. Fill in what you know. ` : ''}
          The agent was {Math.round(ctx.confidence * 100)}% sure of what it read
          {lowConfidence ? ', so check every field.' : '.'}
        </Callout>
      )}
      {err && <p className="mt-2 text-sm text-err">{err}</p>}

      <div className="mt-10 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-10">
          <section>
            <p className="text-xs text-fg-3">theme</p>
            <EditableText
              value={ctx.theme ?? ''}
              placeholder="No theme found. Add one if the hackathon has it."
              onChange={(v) => set('theme', v.trim() || null)}
              className="mt-1 text-lg font-bold tracking-tight"
              multiline
            />
          </section>

          <Block
            title="Judging criteria"
            meta={
              ctx.judgingCriteria.length === 0 ? (
                'none found'
              ) : known.length === 0 ? (
                'no weights given'
              ) : (
                <span className={total === 100 || known.length < weights.length ? undefined : 'text-warn'}>
                  weights total {total}%{total === 100 || known.length < weights.length ? '' : ' · should be 100'}
                </span>
              )
            }
          >
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-xs text-fg-3">
                  <th className="pb-2 font-medium">criterion</th>
                  <th className="pb-2 font-medium">what judges look for</th>
                  <th className="w-24 pb-2 text-right font-medium">weight</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {ctx.judgingCriteria.map((c, i) => {
                  const upd = (patch: Partial<typeof c>) => set('judgingCriteria', ctx.judgingCriteria.map((x, j) => (j === i ? { ...x, ...patch } : x)))
                  return (
                    <tr key={i} className="group border-b border-line align-top">
                      <td className="py-2.5 pr-4 text-sm font-medium">
                        <EditableText value={c.name} onChange={(v) => upd({ name: v.trim() || c.name })} />
                      </td>
                      <td className="py-2.5 pr-4 text-sm text-fg-2">
                        <EditableText value={c.description ?? ''} placeholder="no description" onChange={(v) => upd({ description: v.trim() || null })} multiline />
                      </td>
                      <td className="py-1.5 text-right">
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={c.weight ?? ''}
                            placeholder="–"
                            onChange={(e) => upd({ weight: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })}
                            aria-label={`${c.name} weight`}
                            className="input input-sm w-14 text-right"
                          />
                          <span className="text-xs text-fg-3">%</span>
                        </span>
                      </td>
                      <td className="py-1.5 text-right">
                        <RemoveButton label={`Remove ${c.name}`} onClick={() => set('judgingCriteria', ctx.judgingCriteria.filter((_, j) => j !== i))} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <AddButton onClick={() => set('judgingCriteria', [...ctx.judgingCriteria, { name: 'New criterion', weight: null, description: null }])}>Add criterion</AddButton>
          </Block>

          <Block title="Sponsors" meta={ctx.sponsors.length ? `${ctx.sponsors.length}` : 'none found'}>
            <ul className="border-t border-line">
              {ctx.sponsors.map((s, i) => (
                <li key={i} className="group grid grid-cols-[160px_minmax(0,1fr)_auto] items-baseline gap-x-4 border-b border-line py-2.5">
                  <span className="text-sm font-medium">{s.name}</span>
                  <span className="min-w-0 text-sm text-fg-2">
                    {s.tech.join(', ') || <span className="text-fg-3">no tech listed</span>}
                    {s.prizeTrack && <span className="ml-2 text-xs text-fg-3">track · {s.prizeTrack}</span>}
                  </span>
                  <RemoveButton label={`Remove ${s.name}`} onClick={() => set('sponsors', ctx.sponsors.filter((_, j) => j !== i))} />
                </li>
              ))}
            </ul>
          </Block>

          {ctx.providedProblemStatements.length > 0 && (
            <Block title="Problem statements given by the organisers" meta={`${ctx.providedProblemStatements.length}`}>
              <ul className="border-t border-line">
                {ctx.providedProblemStatements.map((p) => (
                  <li key={p.id} className="border-b border-line py-2.5">
                    <span className="block text-sm font-medium">{p.title}</span>
                    <span className="mt-0.5 block text-sm text-fg-2">{p.text}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-10">
          <Block title="Event">
            <dl className="border-t border-line">
              <Row label="Name" value={ctx.name} onChange={(v) => set('name', v.trim() || ctx.name)} />
              <Row label="Deadline" value={ctx.deadline ?? ''} display={formatDeadline(ctx.deadline)} placeholder="not found" onChange={(v) => set('deadline', v.trim() || null)} />
              <Row label="Platform" value={ctx.platform ?? ''} placeholder="not found" onChange={(v) => set('platform', v.trim() || null)} />
              <Row label="Team size" value={ctx.teamLimits ?? ''} placeholder="not found" onChange={(v) => set('teamLimits', v.trim() || null)} />
              <Row label="Source" value={ctx.url ?? ''} placeholder="pasted text" mono readOnly />
            </dl>
          </Block>

          <Block title="Prizes" meta={ctx.prizes.length ? `${ctx.prizes.length}` : 'none found'}>
            <ul className="border-t border-line">
              {ctx.prizes.map((p, i) => (
                <li key={i} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
                  <span className="min-w-0">
                    <span className="text-sm">{p.name}</span>
                    {p.sponsor && <span className="ml-2 text-xs text-fg-3">{p.sponsor}</span>}
                  </span>
                  <span className="max-w-[55%] text-right text-sm font-bold">{p.value ?? ''}</span>
                </li>
              ))}
            </ul>
          </Block>

          <Block title="Submission requirements" meta={ctx.submissionRequirements.length ? `${ctx.submissionRequirements.length}` : 'none found'}>
            <ul className="border-t border-line">
              {ctx.submissionRequirements.map((r, i) => (
                <li key={i} className="group flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm">
                  <span className="min-w-0">{r}</span>
                  <RemoveButton label="Remove requirement" onClick={() => set('submissionRequirements', ctx.submissionRequirements.filter((_, j) => j !== i))} />
                </li>
              ))}
            </ul>
          </Block>
        </div>
      </div>
    </div>
  )
}

function formatDeadline(iso: string | null) {
  if (!iso) return null
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return iso
  return new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/* ================================================================ small parts */

function Block({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <SectionTitle meta={meta}>{title}</SectionTitle>
      {children}
    </section>
  )
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      iconOnly
      icon={Trash2}
      aria-label={label}
      onClick={onClick}
      className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
    />
  )
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 inline-flex items-center gap-1.5 text-xs text-fg-3 hover:text-fg-2">
      <Plus size={12} strokeWidth={2} aria-hidden />
      {children}
    </button>
  )
}

/** Inline text that turns into an input on click. */
function EditableText({
  value,
  onChange,
  placeholder,
  className,
  multiline,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  multiline?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  if (editing) {
    const done = () => (onChange(draft), setEditing(false))
    return multiline ? (
      <Textarea
        rows={2}
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        className="text-sm font-normal"
      />
    ) : (
      <Input
        inputSize="sm"
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => (e.key === 'Enter' ? done() : e.key === 'Escape' && setEditing(false))}
      />
    )
  }
  return (
    <button
      type="button"
      onClick={() => (setDraft(value), setEditing(true))}
      className={cn('block w-full cursor-text rounded-sm text-left hover:bg-surface-2/50', !value && 'text-fg-3', className)}
      title="Click to edit"
    >
      {value || placeholder}
    </button>
  )
}

/** A definition row that can be edited in place. */
function Row({
  label,
  value,
  display,
  placeholder,
  mono,
  readOnly,
  onChange,
}: {
  label: string
  value: string
  display?: string | null
  placeholder?: string
  mono?: boolean
  readOnly?: boolean
  onChange?: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  return (
    <div className="group grid grid-cols-[110px_minmax(0,1fr)_32px] items-center gap-x-4 border-b border-line py-2.5">
      <dt className="text-sm text-fg-3">{label}</dt>
      <dd className="min-w-0">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              onChange?.(draft)
              setEditing(false)
            }}
            className="flex items-center gap-2"
          >
            <Input inputSize="sm" mono={mono} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus aria-label={label} />
            <Button size="sm" variant="ghost" iconOnly icon={Check} type="submit" aria-label="Save" />
            <Button size="sm" variant="ghost" iconOnly icon={X} aria-label="Cancel" onClick={() => setEditing(false)} />
          </form>
        ) : value ? (
          <Truncate text={display ?? value} mono={mono} className={mono ? 'text-xs' : 'text-sm'} />
        ) : (
          <span className="text-sm text-fg-3">{placeholder}</span>
        )}
      </dd>
      {!editing && !readOnly && (
        <Button
          size="sm"
          variant="ghost"
          iconOnly
          icon={Pencil}
          aria-label={`Edit ${label}`}
          onClick={() => {
            setDraft(value)
            setEditing(true)
          }}
          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        />
      )}
    </div>
  )
}
