import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Link2, Play } from 'lucide-react'
import { estimatePlan } from '../../../shared/finder/plan'
import { CreateRunRequest } from '../../../shared/finder/schemas'
import { AGENT_NAMES, agentFromServer, useShell } from '../../components/shell/shell-context'
import { Button, Field, Input, Stepper, Textarea, TokenEstimate } from '../../components/ui'
import { finderCalls } from '../../../shared/tokens'
import { errorMessage } from '../../lib/api'
import { cn } from '../../lib/cn'
import { finderApi } from '../../lib/finder-api'
import { intakeApi } from '../../lib/intake-api'
import type { HackathonContext } from '../../../shared/finder/schemas'
import { draftKey, EMPTY_DRAFT, readDraft, toRequest, type IntakeDraft } from './intake-draft'
import { DEPTHS, MODES, STAGE_LABEL } from './labels'

const INSIDER_PROMPTS = [
  'I work as … and every week I have to …',
  'I am part of … (a community, forum, club or group chat)',
  'Where I live, … is a constant problem',
  'A tool I use daily that annoys me: …',
  'Something that went wrong for me recently: …',
]


/** Situation → details → depth → plan preview, then create + start (spec §6 stage 0, §8). */
export function FinderIntake({
  projectPath,
  prefill,
  agentReady,
  isMock,
  onStarted,
  onCancel,
}: {
  projectPath: string
  prefill: IntakeDraft | null
  agentReady: boolean
  isMock: boolean
  onStarted: (runId: string) => void
  onCancel?: () => void
}) {
  const [step, setStep] = useState(0)
  const { agent } = useShell()
  const agentName = agent ? AGENT_NAMES[agentFromServer(agent.name)] : 'agent'
  const [d, setD] = useState<IntakeDraft>(() => prefill ?? readDraft(projectPath) ?? EMPTY_DRAFT)
  const [showPaste, setShowPaste] = useState(!!d.pasted)
  const [error, setError] = useState('')
  const [starting, setStarting] = useState(false)
  const set = <K extends keyof IntakeDraft>(k: K, v: IntakeDraft[K]) => setD((x) => ({ ...x, [k]: v }))

  // Details confirmed on the Intake page: prefill the link, and the run reuses them (no agent call).
  const [confirmed, setConfirmed] = useState<HackathonContext | null>(null)
  useEffect(() => {
    let closed = false
    intakeApi
      .get()
      .then((r) => {
        if (closed || !r.confirmed) return
        setConfirmed(r.confirmed)
        const url = r.confirmed.url
        if (url) setD((x) => (x.url.trim() || x.pasted.trim() ? x : { ...x, url }))
      })
      .catch(() => {})
    return () => {
      closed = true
    }
  }, [])
  const norm = (u: string) =>
    u.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[#?].*$/, '').replace(/\/+$/, '')
  const reusesIntake = !!confirmed && !d.pasted.trim() && (!d.url.trim() || (!!confirmed.url && norm(confirmed.url) === norm(d.url)))

  useEffect(() => {
    try {
      localStorage.setItem(draftKey(projectPath), JSON.stringify(d))
    } catch {
      /* drafts are a convenience only */
    }
  }, [d, projectPath])

  const parsed = useMemo(() => CreateRunRequest.safeParse(toRequest(d)), [d])
  // Field-level errors only appear once the user has tried to move on.
  const [tried, setTried] = useState(false)
  const issue = (path: string) =>
    parsed.success || !tried ? null : (parsed.error.issues.find((i) => i.path.join('.') === path)?.message ?? null)
  const plan = estimatePlan(d.mode, d.depth, { hasContextSource: !reusesIntake && !!(d.url.trim() || d.pasted.trim()) })

  const urlInvalid = !parsed.success && parsed.error.issues.some((i) => i.path.join('.') === 'inputs.hackathonUrl')
  const detailsError = (() => {
    if (d.url.trim() && urlInvalid) return 'The hackathon URL is not a valid web address.'
    if (!(Number(d.hours) > 0)) return 'Hours available must be more than 0.'
    if (!(Number.isInteger(Number(d.teamSize)) && Number(d.teamSize) > 0)) return 'Team size must be a whole number.'
    if (!parsed.success) return parsed.error.issues[0]?.message ?? 'Check the details.'
    return null
  })()

  const STEPS = ['Situation', 'Details', 'Depth', 'Plan']
  const next = () => {
    setError('')
    if (step === 1) setTried(true)
    if (step === 1 && detailsError) return setError(detailsError)
    setStep((s) => Math.min(3, s + 1))
  }

  async function start() {
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check the details.')
    setStarting(true)
    setError('')
    try {
      const { runId } = await finderApi.create(parsed.data)
      await finderApi.start(runId)
      onStarted(runId)
    } catch (e) {
      setError(errorMessage(e))
      setStarting(false)
    }
  }

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <Stepper steps={STEPS.map((label, i) => ({ label, status: i < step ? 'done' : i === step ? 'current' : 'locked' }))} />
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Back to current run
          </Button>
        )}
      </div>

      <div className="mt-8 max-w-[760px]">
        {step === 0 && (
          <section aria-labelledby="sit-h">
            <h2 id="sit-h" className="text-lg font-bold tracking-tight">
              What situation are you in?
            </h2>
            <ul className="mt-4 border-t border-line" role="radiogroup" aria-labelledby="sit-h">
              {MODES.map((m) => (
                <li key={m.id}>
                  <label
                    className={cn(
                      'grid cursor-pointer grid-cols-[20px_minmax(0,1fr)] items-baseline gap-x-3 border-b border-line px-2 py-3.5 transition-colors duration-[var(--dur-fast)]',
                      d.mode === m.id ? 'bg-surface-2' : 'hover:bg-surface-2',
                    )}
                  >
                    <input type="radio" name="mode" checked={d.mode === m.id} onChange={() => set('mode', m.id)} className="accent-[var(--color-accent)]" />
                    <span>
                      <span className="block text-base font-medium">{m.label}</span>
                      <span className="block text-sm text-fg-2">{m.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}

        {step === 1 && (
          <section className="flex flex-col gap-6" aria-label="Details">
            <div className="flex flex-col gap-2">
              <Field
                label={`Hackathon page${d.mode === 'open' || d.mode === 'own' ? ' (optional)' : ''}`}
                hint="We read the rules, judging criteria, sponsors and deadline from it. You check the result before anything else runs."
              >
                {(id) => <Input id={id} icon={Link2} placeholder="https://devpost.com/…" value={d.url} onChange={(e) => set('url', e.target.value)} />}
              </Field>
              {reusesIntake && confirmed && (
                <p className="text-xs text-fg-3">
                  Using the details you confirmed on Intake for <span className="text-fg-2">{confirmed.name}</span>. No need to read the page again.
                </p>
              )}
              {showPaste ? (
                <Field label="Or paste the rules text">
                  {(id) => <Textarea id={id} rows={4} value={d.pasted} onChange={(e) => set('pasted', e.target.value)} placeholder="Paste the rules, judging criteria and prizes" />}
                </Field>
              ) : (
                <button type="button" className="self-start text-xs text-fg-2 underline decoration-line-strong underline-offset-4 hover:text-fg" onClick={() => setShowPaste(true)}>
                  No link? Paste the rules text instead
                </button>
              )}
            </div>

            {d.mode === 'theme' && (
              <Field label="Theme or track" hint="Optional if the page states it.">
                {(id) => <Input id={id} placeholder="e.g. Tools for local civic resilience" value={d.theme} onChange={(e) => set('theme', e.target.value)} />}
              </Field>
            )}
            {d.mode === 'list' && (
              <Field label="The problem statements they gave you" hint="One per line, or separated by blank lines." error={issue('inputs.statementList') ?? undefined}>
                {(id) => <Textarea id={id} rows={6} value={d.statementList} onChange={(e) => set('statementList', e.target.value)} placeholder={'1. …\n2. …\n3. …'} />}
              </Field>
            )}
            {d.mode === 'own' && (
              <Field label="Your problem, in a paragraph" hint="Who has it, when it happens, and what they do about it today." error={issue('inputs.profile.ownProblem') ?? undefined}>
                {(id) => <Textarea id={id} rows={5} value={d.ownProblem} onChange={(e) => set('ownProblem', e.target.value)} />}
              </Field>
            )}

            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Field label="Hours available">{(id) => <Input id={id} type="number" min={1} value={d.hours} onChange={(e) => set('hours', e.target.value)} />}</Field>
              <Field label="Team size">{(id) => <Input id={id} type="number" min={1} value={d.teamSize} onChange={(e) => set('teamSize', e.target.value)} />}</Field>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field label="Skills" hint="Comma separated.">{(id) => <Input id={id} placeholder="React, Python, design" value={d.skills} onChange={(e) => set('skills', e.target.value)} />}</Field>
              <Field label="Interests" hint="Comma separated.">{(id) => <Input id={id} placeholder="climate, music, healthcare" value={d.interests} onChange={(e) => set('interests', e.target.value)} />}</Field>
            </div>

            <div className="border-t border-line pt-6">
              <Field
                label="Insider access: your unfair advantage"
                hint="The best hackathon problems come from somewhere you have access other teams don't: a job, a community, a place, a tool you live in. Be specific. This stays in your project folder and is only sent to your own agent."
              >
                {(id) => (
                  <Textarea
                    id={id}
                    rows={5}
                    value={d.insider}
                    onChange={(e) => set('insider', e.target.value)}
                    placeholder="I volunteer with a flood-response group that coordinates in a WhatsApp chat. Half our older members only use SMS…"
                  />
                )}
              </Field>
              <div className="mt-3 flex flex-wrap gap-2" aria-label="Example prompts">
                {INSIDER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => set('insider', (d.insider ? d.insider.replace(/\s*$/, '\n') : '') + p)}
                    className="pill cursor-pointer transition-colors duration-[var(--dur-fast)] hover:border-line-strong hover:text-fg"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="depth-h">
            <h2 id="depth-h" className="text-lg font-bold tracking-tight">
              How deep should it dig?
            </h2>
            <ul className="mt-4 border-t border-line" role="radiogroup" aria-labelledby="depth-h">
              {DEPTHS.map((x) => {
                const p = estimatePlan(d.mode, x.id, { hasContextSource: !reusesIntake && !!(d.url.trim() || d.pasted.trim()) })
                return (
                  <li key={x.id}>
                    <label
                      className={cn(
                        'grid cursor-pointer grid-cols-[20px_minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-line px-2 py-3.5 transition-colors duration-[var(--dur-fast)]',
                        d.depth === x.id ? 'bg-surface-2' : 'hover:bg-surface-2',
                      )}
                    >
                      <input type="radio" name="depth" checked={d.depth === x.id} onChange={() => set('depth', x.id)} className="accent-[var(--color-accent)]" />
                      <span>
                        <span className="block text-base font-medium">{x.label}</span>
                        <span className="block text-sm text-fg-2">{x.hint}</span>
                      </span>
                      <span className="text-right text-xs whitespace-nowrap text-fg-3">
                        ~{p.totalCalls} calls
                        <br />
                        <TokenEstimate calls={finderCalls(p.stages)} />
                        <br />
                        {p.estimatedMinutes.low}–{p.estimatedMinutes.high} min
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="plan-h">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-xs text-fg-3">agent calls</p>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="text-display font-black tracking-tight text-accent">~{plan.totalCalls}</span>
                  <span className="text-lg font-bold text-fg-3">
                    {plan.estimatedMinutes.low}–{plan.estimatedMinutes.high} min
                  </span>
                  <TokenEstimate calls={finderCalls(plan.stages)} className="text-lg font-bold" />
                </p>
              </div>
              <p className="max-w-[36ch] text-sm text-fg-2">
                {isMock
                  ? 'Mock agent: canned answers, no tokens used.'
                  : `Runs on your own ${agentName}, ${plan.concurrency} calls at a time, and uses your plan's quota. Nothing runs until you press Start.`}
              </p>
            </div>
            <h2 id="plan-h" className="mt-8 text-sm font-medium">
              How your idea gets picked
            </h2>
            <table className="mt-2 w-full border-collapse text-left">
              <tbody>
                {plan.stages.map((s, i) => (
                  <tr key={s.stage} className="border-t border-line">
                    <td className="w-8 py-2.5 text-xs text-fg-3">{String(i + 1).padStart(2, '0')}</td>
                    <td className="py-2.5 pr-4 text-sm font-medium">{STAGE_LABEL[s.stage]}</td>
                    <td className="py-2.5 pr-4 text-sm text-fg-2">{s.note}</td>
                    <td className="py-2.5 pr-4 text-right text-sm">{s.calls || '–'}</td>
                    <td className="py-2.5 text-right">{s.calls > 0 && <TokenEstimate calls={finderCalls([s])} label="" />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {plan.stages[0].calls > 0 && (
              <p className="mt-3 text-xs text-fg-3">After step 01 the run pauses so you can check the hackathon details before any more calls.</p>
            )}
          </section>
        )}

        {error && <p className="mt-6 text-sm text-err" role="alert">{error}</p>}

        <div className="mt-8 flex items-center gap-3 border-t border-line pt-6">
          {step > 0 && (
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep((s) => s - 1)}>
              Back
            </Button>
          )}
          <div className="flex-1" />
          {step < 3 ? (
            <Button variant="primary" iconRight={ArrowRight} onClick={next}>
              Next
            </Button>
          ) : (
            <Button variant="primary" icon={Play} loading={starting} disabled={!agentReady} onClick={start} className="h-10 px-5">
              Find my idea
            </Button>
          )}
        </div>
        {step === 3 && !agentReady && <p className="mt-2 text-right text-xs text-err">Fix the agent connection above to start.</p>}
      </div>
    </div>
  )
}
