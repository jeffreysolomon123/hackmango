import { useState } from 'react'
import { AlertTriangle, Check, Plus, Trash2 } from 'lucide-react'
import { HackathonContext } from '../../../shared/finder/schemas'
import { Button, Callout, Field, Input, ScoreBar, SectionTitle, Textarea } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { cn } from '../../lib/cn'
import { finderApi } from '../../lib/finder-api'

/** Does a "missing field" note refer to this field? Matches loosely ("judging weights" → criteria). */
const isMissing = (missing: string[], ...words: string[]) =>
  missing.some((m) => words.some((w) => m.toLowerCase().includes(w)))

/**
 * The Stage 1 approval gate (spec §6, §8): the parsed hackathon details, editable,
 * with confidence and missing fields highlighted. Nothing else runs until confirmed.
 */
export function ContextGate({ runId, parsed, onConfirmed, onCancel }: { runId: string; parsed: HackathonContext; onConfirmed: () => void; onCancel: () => void }) {
  const [ctx, setCtx] = useState<HackathonContext>(parsed)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof HackathonContext>(k: K, v: HackathonContext[K]) => setCtx((c) => ({ ...c, [k]: v }))
  const miss = ctx.missingFields

  async function confirm() {
    const check = HackathonContext.safeParse({ ...ctx, url: ctx.url?.trim() || null })
    if (!check.success) return setError(`${check.error.issues[0].path.join('.')}: ${check.error.issues[0].message}`)
    setBusy(true)
    setError('')
    try {
      await finderApi.confirm(runId, check.data)
      onConfirmed()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  const warn = (on: boolean) => cn(on && 'border-warn')

  return (
    <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight">Check the hackathon details</h2>
        <p className="mt-2 max-w-[60ch] text-base text-fg-2">
          This is what your agent read from the page. Fix anything wrong: every later step scores problems against it.
          Nothing else runs until you continue.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Name">{(id) => <Input id={id} value={ctx.name} onChange={(e) => set('name', e.target.value)} className={warn(isMissing(miss, 'name'))} />}</Field>
          <Field label="Platform">{(id) => <Input id={id} value={ctx.platform ?? ''} placeholder="devpost, devfolio…" onChange={(e) => set('platform', e.target.value || null)} />}</Field>
          <Field label="Theme">{(id) => <Input id={id} value={ctx.theme ?? ''} onChange={(e) => set('theme', e.target.value || null)} className={warn(isMissing(miss, 'theme'))} />}</Field>
          <Field label="Deadline" hint="ISO date and time if you know it.">
            {(id) => <Input id={id} value={ctx.deadline ?? ''} placeholder="2026-11-30T14:00:00Z" onChange={(e) => set('deadline', e.target.value || null)} className={warn(isMissing(miss, 'deadline'))} />}
          </Field>
          <Field label="Team limits">{(id) => <Input id={id} value={ctx.teamLimits ?? ''} onChange={(e) => set('teamLimits', e.target.value || null)} className={warn(isMissing(miss, 'team'))} />}</Field>
          <Field label="URL">{(id) => <Input id={id} mono value={ctx.url ?? ''} onChange={(e) => set('url', e.target.value || null)} />}</Field>
        </div>

        <section className="mt-10">
          <SectionTitle meta={isMissing(miss, 'judging', 'criteria', 'weight') ? <span className="text-warn">incomplete</span> : `${ctx.judgingCriteria.length} criteria`}>
            Judging criteria
          </SectionTitle>
          <ul className="border-t border-line">
            {ctx.judgingCriteria.map((c, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,180px)_72px_minmax(0,1fr)_32px] items-center gap-2 border-b border-line py-2">
                <Input inputSize="sm" aria-label="Criterion" value={c.name} onChange={(e) => set('judgingCriteria', ctx.judgingCriteria.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Input
                  inputSize="sm"
                  type="number"
                  aria-label="Weight %"
                  placeholder="%"
                  value={c.weight ?? ''}
                  onChange={(e) => set('judgingCriteria', ctx.judgingCriteria.map((x, j) => (j === i ? { ...x, weight: e.target.value === '' ? null : Number(e.target.value) } : x)))}
                />
                <Input inputSize="sm" aria-label="Description" value={c.description ?? ''} placeholder="What judges look for" onChange={(e) => set('judgingCriteria', ctx.judgingCriteria.map((x, j) => (j === i ? { ...x, description: e.target.value || null } : x)))} />
                <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Remove ${c.name}`} onClick={() => set('judgingCriteria', ctx.judgingCriteria.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" icon={Plus} className="mt-2 -ml-2" onClick={() => set('judgingCriteria', [...ctx.judgingCriteria, { name: '', weight: null, description: null }])}>
            Add criterion
          </Button>
        </section>

        <section className="mt-10">
          <SectionTitle meta={`${ctx.sponsors.length} sponsors`}>Sponsors</SectionTitle>
          <ul className="border-t border-line">
            {ctx.sponsors.map((s, i) => (
              <li key={i} className="grid grid-cols-[minmax(0,160px)_minmax(0,1fr)_minmax(0,180px)_32px] items-center gap-2 border-b border-line py-2">
                <Input inputSize="sm" aria-label="Sponsor" value={s.name} onChange={(e) => set('sponsors', ctx.sponsors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Input
                  inputSize="sm"
                  aria-label="Technology"
                  placeholder="APIs, comma separated"
                  value={s.tech.join(', ')}
                  onChange={(e) => set('sponsors', ctx.sponsors.map((x, j) => (j === i ? { ...x, tech: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) } : x)))}
                />
                <Input inputSize="sm" aria-label="Prize track" placeholder="Prize track" value={s.prizeTrack ?? ''} onChange={(e) => set('sponsors', ctx.sponsors.map((x, j) => (j === i ? { ...x, prizeTrack: e.target.value || null } : x)))} />
                <Button size="sm" variant="ghost" iconOnly icon={Trash2} aria-label={`Remove ${s.name}`} onClick={() => set('sponsors', ctx.sponsors.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" icon={Plus} className="mt-2 -ml-2" onClick={() => set('sponsors', [...ctx.sponsors, { name: '', tech: [], prizeTrack: null }])}>
            Add sponsor
          </Button>
        </section>

        <section className="mt-10">
          <Field label="Submission requirements" hint="One per line.">
            {(id) => (
              <Textarea
                id={id}
                rows={3}
                value={ctx.submissionRequirements.join('\n')}
                onChange={(e) => set('submissionRequirements', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))}
                className={warn(isMissing(miss, 'submission'))}
              />
            )}
          </Field>
        </section>

        {ctx.providedProblemStatements.length > 0 && (
          <section className="mt-10">
            <SectionTitle meta={`${ctx.providedProblemStatements.length}`}>Provided problem statements</SectionTitle>
            <ol className="border-t border-line">
              {ctx.providedProblemStatements.map((s) => (
                <li key={s.id} className="grid grid-cols-[80px_minmax(0,1fr)] gap-x-3 border-b border-line py-2.5 text-sm">
                  <span className="truncate text-xs text-fg-3" title={s.id}>
                    {s.id}
                  </span>
                  <span>{s.text}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <aside className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-6 lg:self-start">
        <ScoreBar label="Parser confidence" display={`${Math.round(ctx.confidence * 100)}%`} value={ctx.confidence * 10} size="lg" />
        {miss.length > 0 ? (
          <Callout tone="warn" icon={AlertTriangle} title={`${miss.length} thing${miss.length === 1 ? '' : 's'} not found`}>
            <ul className="mt-1 list-inside list-disc">
              {miss.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-fg-3">Fill in what you know. Fields with an amber border are the ones affected.</p>
          </Callout>
        ) : (
          <p className="text-sm text-fg-2">Nothing reported missing. Still worth a quick read.</p>
        )}
        {error && <p className="text-sm text-err" role="alert">{error}</p>}
        <div className="flex flex-col gap-2 border-t border-line pt-6">
          <Button variant="primary" icon={Check} loading={busy} onClick={confirm} className="h-10 text-base">
            Looks right, continue
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel run
          </Button>
        </div>
      </aside>
    </div>
  )
}
