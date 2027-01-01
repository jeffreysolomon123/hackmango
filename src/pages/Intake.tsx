import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, ArrowRight, Check, CircleCheck, FileSearch, Link2, LoaderCircle, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import type { HackathonContext } from '../../shared/finder/schemas'
import type { IntakeState } from '../../shared/intake/schemas'
import { useShell } from '../components/shell/shell-context'
import { Button, Callout, DateTimeInput, DetailsToggle, EmptyState, Input, Skeleton, Textarea, Truncate } from '../components/ui'
import { cn } from '../lib/cn'
import { formatDuration, useTicker } from '../lib/finder-api'
import { useIntake } from '../lib/intake-api'

/* ================================================================ page */

export default function Intake() {
  const { folder, openFolderModal, refreshHackathon } = useShell()
  const intake = useIntake(!!folder, folder?.path ?? '')
  const d = intake.data
  const running = d?.state?.status === 'running'
  const [rereading, setRereading] = useState(false)

  // What to show: the latest parse if there is one, otherwise the confirmed details.
  const shown = d?.parsed ?? d?.confirmed ?? null
  const isConfirmed = !!(shown && d?.confirmed && JSON.stringify(shown) === JSON.stringify(d.confirmed))
  const failed = d?.state && (d.state.status === 'failed' || d.state.status === 'interrupted')

  return (
    <div className="mx-auto w-full max-w-[880px] px-6 pt-10 pb-24 sm:px-10">
      <header>
        <p className="label">Step 1 · Details</p>
        <h1 className="mt-2 text-xl font-bold tracking-tight">Your hackathon</h1>
        <p className="mt-2 max-w-[60ch] text-base text-fg-2">Paste the page once. Every idea, plan and pitch is shaped by its rules and judging criteria.</p>
      </header>

      {!folder ? (
        <div className="mt-8">
          <EmptyState
            icon={FileSearch}
            title="Open a project folder first"
            description="HackMango saves the hackathon details inside your project folder, so it needs one open."
            action={
              <Button variant="primary" onClick={openFolderModal}>
                Open a folder
              </Button>
            }
          />
        </div>
      ) : intake.loading ? (
        <div className="mt-8 flex flex-col gap-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          {intake.error && (
            <div className="mt-6">
              <Callout tone="err" icon={AlertTriangle} title="Could not reach the HackMango server">
                {intake.error}
              </Callout>
            </div>
          )}

          {running && d?.state ? (
            <Reading state={d.state} onCancel={intake.cancel} />
          ) : shown && !rereading && !failed ? (
            <SourceSummary state={d?.state ?? null} url={shown.url} onReread={() => setRereading(true)} />
          ) : (
            <SourceForm
              key={d?.state?.startedAt ?? d?.confirmed?.url ?? 'new'}
              initialUrl={d?.state?.source.url ?? d?.confirmed?.url ?? ''}
              initialText={d?.state?.source.text ?? ''}
              primary={!shown}
              onParse={async (src) => {
                await intake.parse(src)
                setRereading(false)
              }}
              onCancel={shown ? () => setRereading(false) : undefined}
            />
          )}

          {!running && d?.state?.status === 'done' && d.state.message && (
            <div className="mt-4">
              <Callout tone="warn" icon={AlertTriangle} title="The site would not let HackMango read all of it">
                {d.state.message}
              </Callout>
            </div>
          )}
          {!running && failed && (
            <div className="mt-4">
              <Callout tone="err" icon={AlertTriangle} title="The page could not be read">
                {d!.state!.message}
              </Callout>
            </div>
          )}

          {!running && shown && (
            <Details
              key={JSON.stringify(shown)}
              initial={shown}
              confirmed={isConfirmed}
              onConfirm={async (c) => {
                await intake.confirm(c)
                await refreshHackathon()
              }}
            />
          )}
        </>
      )}
    </div>
  )
}

/* ================================================================ source */

function SourceForm({
  initialUrl,
  initialText,
  primary,
  onParse,
  onCancel,
}: {
  initialUrl: string
  initialText: string
  /** The page's main action (nothing read yet), or a secondary "read again". */
  primary: boolean
  onParse: (src: { url: string | null; text: string | null }) => Promise<void>
  onCancel?: () => void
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
    <form onSubmit={submit} className="card mt-8 p-6">
      <label htmlFor="intake-url" className="text-sm font-bold">
        Hackathon page
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input
          id="intake-url"
          icon={Link2}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://devpost.com/…  or the hackathon's own site"
          className="h-11 text-base"
        />
        <Button variant={primary ? 'primary' : 'secondary'} type="submit" loading={busy} className="h-11 shrink-0 px-6">
          {primary ? 'Read the page' : 'Read again'}
        </Button>
        {onCancel && (
          <Button variant="ghost" className="h-11 shrink-0" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {showPaste ? (
        <div className="mt-3">
          <Textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the rules, judging criteria, prizes and deadline (used instead of, or together with, the link)"
            aria-label="Pasted hackathon page text"
          />
          <button type="button" className="mt-2 text-xs font-semibold text-fg-3 hover:text-fg-2" onClick={() => (setShowPaste(false), setText(''))}>
            Remove pasted text
          </button>
        </div>
      ) : (
        <button type="button" className="mt-3 text-xs font-semibold text-fg-3 hover:text-fg-2" onClick={() => setShowPaste(true)}>
          Site blocks bots or needs a login? Paste the page text instead
        </button>
      )}
      {err && <p className="mt-2 text-sm text-err">{err}</p>}
    </form>
  )
}

/** Once read: where it came from, in one quiet line, with a way to read it again. */
function SourceSummary({ state, url, onReread }: { state: IntakeState | null; url: string | null; onReread: () => void }) {
  const from = url ? url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : 'pasted text'
  const at = state?.finishedAt ? new Date(state.finishedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null
  return (
    <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-2">
      <Link2 size={16} strokeWidth={2} className="shrink-0 text-fg-3" aria-hidden />
      <span className="min-w-0">
        Read from <span className="font-semibold text-fg">{from}</span>
        {at && <span className="text-fg-3"> · {at}</span>}
      </span>
      <button type="button" onClick={onReread} className="inline-flex items-center gap-1.5 font-semibold text-fg-3 hover:text-fg">
        <RotateCcw size={14} strokeWidth={2} aria-hidden /> Read again
      </button>
    </div>
  )
}

/* ================================================================ reading (live) */

function Reading({ state, onCancel }: { state: IntakeState; onCancel: () => Promise<void> }) {
  const now = useTicker(true)
  const [stopping, setStopping] = useState(false)
  return (
    <div className="card mt-8 flex items-center gap-4 p-6" role="status">
      <LoaderCircle size={24} strokeWidth={2.25} className="shrink-0 animate-spin text-accent" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-base font-bold">Reading the hackathon page…</p>
        <p className="text-sm text-fg-3">Usually about a minute · {formatDuration(now - Date.parse(state.startedAt))}</p>
      </div>
      <Button
        size="sm"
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
  const weightsOff = known.length === weights.length && known.length > 0 && total !== 100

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

  const unsure = ctx.confidence < 0.6
  const missing = ctx.missingFields

  return (
    <div className="mt-6 flex flex-col gap-6">
      {/* the one decision on this page */}
      {confirmed && !dirty ? (
        <div className="card flex flex-wrap items-center gap-4 border-ok/40 bg-ok-dim p-5">
          <CircleCheck size={24} strokeWidth={2} className="shrink-0 text-ok-ink" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold">Details confirmed</p>
            <p className="text-sm text-fg-2">Idea and Plan work from these. You can still edit them below.</p>
          </div>
          <Link to="/finder" className="btn btn-primary">
            Find a problem <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="card flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold">{dirty && confirmed ? 'Save your changes' : 'Check the details, then confirm'}</p>
            <p className="text-sm text-fg-2">
              {missing.length > 0 ? `Not found on the page: ${missing.join(', ')}. Fill in what you know.` : unsure ? 'Some of this may be wrong, so check every field.' : 'Click anything to fix it.'}
            </p>
          </div>
          <Button variant="primary" icon={Check} loading={saving} onClick={confirm}>
            {confirmed ? 'Save changes' : 'Looks right, confirm'}
          </Button>
        </div>
      )}
      {err && <p className="text-sm text-err">{err}</p>}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Panel title="Event">
          <dl className="divide-y divide-line">
            <Row label="Name" value={ctx.name} onChange={(v) => set('name', v.trim() || ctx.name)} />
            <div className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-x-3 py-2">
              <dt className="pt-1.5 text-sm text-fg-3">Deadline</dt>
              <dd className="min-w-0">
                <DateTimeInput inputSize="sm" value={ctx.deadline} onChange={(v) => set('deadline', v)} aria-label="Deadline" />
              </dd>
            </div>
            <Row label="Team size" value={ctx.teamLimits ?? ''} placeholder="not found" onChange={(v) => set('teamLimits', v.trim() || null)} />
          </dl>
          <p className="mt-4 text-xs font-semibold text-fg-3">Theme</p>
          <EditableText
            value={ctx.theme ?? ''}
            placeholder="No theme found. Add one if the hackathon has it."
            onChange={(v) => set('theme', v.trim() || null)}
            className="mt-1 text-sm text-fg"
            multiline
          />
        </Panel>

        <Panel title="Prizes" meta={ctx.prizes.length ? undefined : 'none found'}>
          <ul className="divide-y divide-line">
            {ctx.prizes.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-4 py-2.5">
                <span className="min-w-0 text-sm">
                  {p.name}
                  {p.sponsor && <span className="ml-2 text-xs text-fg-3">{p.sponsor}</span>}
                </span>
                <span className="max-w-[50%] text-right text-sm font-bold">{p.value ?? ''}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel
        title="Judging criteria"
        meta={
          ctx.judgingCriteria.length === 0 ? 'none found' : weightsOff ? <span className="text-warn">weights add up to {total}%, not 100%</span> : undefined
        }
      >
        <ul className="divide-y divide-line">
          {ctx.judgingCriteria.map((c, i) => {
            const upd = (patch: Partial<typeof c>) => set('judgingCriteria', ctx.judgingCriteria.map((x, j) => (j === i ? { ...x, ...patch } : x)))
            return (
              <li key={i} className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-start gap-x-3 py-3">
                <div className="min-w-0">
                  <EditableText value={c.name} onChange={(v) => upd({ name: v.trim() || c.name })} className="text-sm font-bold" />
                  <EditableText value={c.description ?? ''} placeholder="Add what judges look for" onChange={(v) => upd({ description: v.trim() || null })} className="mt-0.5 text-sm text-fg-2" multiline />
                </div>
                <span className="inline-flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={c.weight ?? ''}
                    placeholder="–"
                    onChange={(e) => upd({ weight: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })}
                    aria-label={`${c.name} weight`}
                    className="input input-sm w-16 text-right"
                  />
                  <span className="text-xs text-fg-3">%</span>
                </span>
                <RemoveButton label={`Remove ${c.name}`} onClick={() => set('judgingCriteria', ctx.judgingCriteria.filter((_, j) => j !== i))} />
              </li>
            )
          })}
        </ul>
        <AddButton onClick={() => set('judgingCriteria', [...ctx.judgingCriteria, { name: 'New criterion', weight: null, description: null }])}>Add criterion</AddButton>
      </Panel>

      <DetailsToggle storageKey="hackmango.intake.details" label="More details" hideLabel="Hide more details">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Panel title="Sponsors" meta={ctx.sponsors.length ? undefined : 'none found'}>
            <ul className="divide-y divide-line">
              {ctx.sponsors.map((s, i) => (
                <li key={i} className="group flex items-start justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{s.name}</span>
                    <span className="block text-sm text-fg-2">
                      {s.tech.join(', ') || <span className="text-fg-3">no tech listed</span>}
                      {s.prizeTrack && <span className="ml-2 text-xs text-fg-3">track · {s.prizeTrack}</span>}
                    </span>
                  </span>
                  <RemoveButton label={`Remove ${s.name}`} onClick={() => set('sponsors', ctx.sponsors.filter((_, j) => j !== i))} />
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Submission requirements" meta={ctx.submissionRequirements.length ? undefined : 'none found'}>
            <Requirements items={ctx.submissionRequirements} onChange={(v) => set('submissionRequirements', v)} />
          </Panel>

          {ctx.providedProblemStatements.length > 0 && (
            <Panel title="Problem statements from the organisers" className="md:col-span-2">
              <ul className="divide-y divide-line">
                {ctx.providedProblemStatements.map((p) => (
                  <li key={p.id} className="py-2.5">
                    <span className="block text-sm font-bold">{p.title}</span>
                    <span className="mt-0.5 block text-sm text-fg-2">{p.text}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel title="Source" className="md:col-span-2">
            <dl className="divide-y divide-line">
              <Row label="Platform" value={ctx.platform ?? ''} placeholder="not found" onChange={(v) => set('platform', v.trim() || null)} />
              <Row label="Page" value={ctx.url ?? ''} placeholder="pasted text" mono readOnly />
            </dl>
          </Panel>
        </div>
      </DetailsToggle>
    </div>
  )
}

/** What to submit: each line can be edited or deleted, and new ones added at the end. */
function Requirements({ items, onChange }: { items: string[]; onChange: (v: string[]) => void }) {
  /** The line being edited; items.length is a new one. */
  const [editing, setEditing] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const open = (i: number) => (setDraft(items[i] ?? ''), setEditing(i))
  const save = () => {
    const text = draft.trim()
    // An emptied line keeps its old text: deleting has its own button.
    if (text && editing !== null) onChange(editing === items.length ? [...items, text] : items.map((r, j) => (j === editing ? text : r)))
    setEditing(null)
  }
  const editor = (label: string) => (
    <Textarea
      rows={2}
      value={draft}
      autoFocus
      aria-label={label}
      placeholder="e.g. Demo video under 3 minutes"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(null)
        else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault()
          save()
        }
      }}
      className="text-sm"
    />
  )
  return (
    <>
      <ul className="divide-y divide-line">
        {items.map((r, i) => (
          <li key={i} className="py-2 text-sm">
            {editing === i ? (
              editor('Edit requirement')
            ) : (
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 pt-1 break-words">{r}</span>
                <span className="flex shrink-0">
                  <Button size="sm" variant="ghost" iconOnly icon={Pencil} aria-label={`Edit requirement: ${r}`} onClick={() => open(i)} />
                  <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Delete requirement: ${r}`} onClick={() => onChange(items.filter((_, j) => j !== i))} />
                </span>
              </div>
            )}
          </li>
        ))}
        {editing === items.length && <li className="py-2">{editor('New requirement')}</li>}
      </ul>
      {editing !== items.length && <AddButton onClick={() => open(items.length)}>Add requirement</AddButton>}
    </>
  )
}

/* ================================================================ small parts */

function Panel({ title, meta, className, children }: { title: string; meta?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn('card p-5', className)}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {meta && <span className="text-xs font-semibold text-fg-3">{meta}</span>}
      </div>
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
    <button type="button" onClick={onClick} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-fg-3 hover:text-fg">
      <Plus size={14} strokeWidth={2.25} aria-hidden />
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
      className={cn('-mx-1.5 block w-[calc(100%+12px)] cursor-text rounded-sm px-1.5 text-left transition-colors hover:bg-surface-2', className, !value && 'text-fg-3')}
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
  placeholder,
  mono,
  readOnly,
  onChange,
}: {
  label: string
  value: string
  placeholder?: string
  mono?: boolean
  readOnly?: boolean
  onChange?: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  return (
    <div className="group grid grid-cols-[96px_minmax(0,1fr)_32px] items-center gap-x-3 py-2">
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
          <Truncate text={value} mono={mono} className={mono ? 'text-xs' : 'text-sm'} />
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
