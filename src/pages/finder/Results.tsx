import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Award, Check, ChevronDown, GitBranch, MessagesSquare } from 'lucide-react'
import {
  FinalistsOutput,
  LensOutput,
  NoveltyOutput,
  TournamentOutput,
  type EvidenceItem,
  type Finalist,
  type NoveltyCheck,
  type ProblemCandidate,
  type RunMeta,
} from '../../../shared/finder/schemas'
import type { ChatProposal } from '../../../shared/finder/chat'
import { useShell } from '../../components/shell/shell-context'
import { Button, Callout, StatusDot } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { cn } from '../../lib/cn'
import { finderApi } from '../../lib/finder-api'
import { EvidenceDrawer, EvidenceRow } from './evidence'
import { TWISTS } from './labels'
import { ProblemChat } from './ProblemChat'
import { useProblemChat } from './use-problem-chat'
import { BRAND_RGB, NEUTRAL_GLOW_RGB } from '../../lib/brand'

/** Corner-glow colour per finalist ("r g b"): the brand teal for the recommendation, plain white for the rest. */
const FINALIST_GLOW = [BRAND_RGB, NEUTRAL_GLOW_RGB, NEUTRAL_GLOW_RGB]

/* ------------------------------------------------------------------ text helpers */

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length

/** The first n sentences, cut at max characters on a word boundary. */
function firstSentences(s: string, n: number, max: number) {
  const joined = s.split(/(?<=[.!?])\s+/).slice(0, n).join(' ').trim()
  return joined.length <= max ? joined : joined.slice(0, joined.lastIndexOf(' ', max)).replace(/[,;:]$/, '') + '…'
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** The statement shown first: the one-liner when it is short, otherwise the candidate's title. */
const statementOf = (f: Finalist, cand?: ProblemCandidate) =>
  wordCount(f.oneLiner) <= 16 ? f.oneLiner : (cand?.title ?? firstSentences(f.oneLiner, 1, 90))

/**
 * The description under it. New runs write a crisp `summary`; for older runs we
 * build one from what exists: what it is (first sentence of the long one-liner)
 * and who it is for.
 */
function descriptionOf(f: Finalist, cand?: ProblemCandidate) {
  if (f.summary.trim()) return firstSentences(f.summary, 2, 260)
  const what = wordCount(f.oneLiner) > 16 ? firstSentences(f.oneLiner, 1, 140) : (cand?.angleNote ? firstSentences(cand.angleNote.replace(/^[^:]{0,40}:\s*/, ''), 1, 140) : '')
  const who = firstSentences(f.who, 1, 120).replace(/\.$/, '')
  return [what, who && `Built for ${lowerFirst(who)}.`].filter(Boolean).join(' ')
}

/* ------------------------------------------------------------------ small pieces */

/** What the 1-5 crowdedness score means. Ideas at 4-5 only survive the novelty check with a sharper angle. */
const NOVELTY_WORDS = ['', 'almost nothing like it', 'few similar projects', 'some competition', 'crowded, with a sharper angle', 'crowded, with a sharper angle']
const noveltyWords = (crowdedness: number) => NOVELTY_WORDS[Math.round(crowdedness)]
const NOT_CHECKED = 'novelty not checked'

/** The line above the cards. A run finished early may hold ideas nobody checked, so it never says they passed. */
function summaryLine(total: number, checked: number, early: boolean) {
  const ideas = `${total} idea${total === 1 ? '' : 's'}`
  if (early) return `Finished early: ${ideas} from what was found, ${checked === total ? 'all' : checked || 'none'} checked for novelty.`
  return total === 1 ? '1 idea passed the novelty check.' : `${ideas} passed the novelty check. Here are the strongest, best first.`
}

/** Crowdedness 1-5 as five segments; fewer filled = emptier space (good). */
function Crowdedness({ value }: { value: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-fg-3">crowdedness</span>
        <span className="text-xs text-fg-3">{noveltyWords(value)}</span>
      </div>
      <div className="flex items-center gap-3">
        <div className="sectors flex-1" role="meter" aria-valuemin={1} aria-valuemax={5} aria-valuenow={value} aria-label="Crowdedness">
          {[1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="sector">
              <i style={{ width: i <= value ? '100%' : '0%' }} />
            </span>
          ))}
        </div>
        <span className="w-8 shrink-0 text-right text-sm font-bold">{value}/5</span>
      </div>
    </div>
  )
}

/** Reads the model's own verdict word at the start of a fit note ("Strong. …"). */
function fitStrength(fit: string): 'strong' | 'partial' | 'weak' | 'fits' {
  const head = fit.trim().slice(0, 40).toLowerCase()
  if (/^(strong|very strong|excellent|high)\b/.test(head)) return 'strong'
  if (/^(moderate|partial|medium|decent|ok)\b/.test(head)) return 'partial'
  if (/^(weak|low|poor|limited)\b/.test(head)) return 'weak'
  return 'fits'
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="break-inside-avoid pb-4">
      <p className="text-xs text-fg-3">{label}</p>
      <div className="mt-1 text-sm text-fg-2">{children}</div>
    </div>
  )
}

/* ------------------------------------------------------------------ the card */

/**
 * One finalist: the statement, a short description, then "Full analysis" and
 * "Choose". Everything else lives behind Full analysis. The best of the three
 * is marked and set larger.
 */
function FinalistCard({
  f,
  cand,
  check,
  evidence,
  hours,
  best,
  total,
  glow,
  chosen,
  busy,
  onChoose,
  onDiscuss,
  onOpenEvidence,
}: {
  f: Finalist
  cand: ProblemCandidate | undefined
  check: NoveltyCheck | undefined
  evidence: EvidenceItem[]
  hours: number
  best: boolean
  /** How many ideas passed the novelty check in this run. */
  total: number
  glow: string
  chosen: boolean
  busy: boolean
  onChoose: () => void
  onDiscuss: () => void
  onOpenEvidence: (e: EvidenceItem) => void
}) {
  const [open, setOpen] = useState(false)
  const id = `fin-${f.candidateId}`

  return (
    <article className={cn('glow-card', best ? 'p-7' : 'p-5')} style={{ '--glow': glow } as CSSProperties} aria-labelledby={`${id}-h`}>
      {best ? (
        <p className="flex items-center gap-2 text-xs font-medium text-brand">
          <Award size={14} strokeWidth={1.75} aria-hidden /> Top pick{total > 1 ? ` of ${total}` : ''} · {check ? noveltyWords(f.crowdedness) : NOT_CHECKED}
        </p>
      ) : (
        <p className="text-xs text-fg-3">Alternative #{f.rank} · {check ? noveltyWords(f.crowdedness) : NOT_CHECKED}</p>
      )}

      <h2 id={`${id}-h`} className={cn('mt-2 tracking-tight', best ? 'text-xl font-black' : 'text-lg font-bold')}>
        {statementOf(f, cand)}
      </h2>
      <p className={cn('mt-2 max-w-[68ch] text-fg-2', best ? 'text-base' : 'text-sm')}>{descriptionOf(f, cand)}</p>

      <div className={cn('flex flex-wrap items-center gap-3', best ? 'mt-6' : 'mt-4')}>
        <Button
          variant="ghost"
          size={best ? 'md' : 'sm'}
          iconRight={ChevronDown}
          aria-expanded={open}
          aria-controls={`${id}-full`}
          onClick={() => setOpen((o) => !o)}
          className={cn('-ml-2 [&>svg]:transition-transform [&>svg]:duration-[var(--dur-fast)]', open && '[&>svg]:rotate-180')}
        >
          {open ? 'Hide analysis' : 'Full analysis'}
        </Button>
        <Button
          variant={best ? 'primary' : 'secondary'}
          size={best ? 'md' : 'sm'}
          icon={chosen ? Check : undefined}
          loading={busy}
          onClick={onChoose}
          className={best ? 'h-10 px-5' : undefined}
        >
          {chosen ? 'Chosen · open Blueprint' : best ? 'Choose this' : 'Choose'}
        </Button>
        <Button variant="ghost" size={best ? 'md' : 'sm'} icon={MessagesSquare} onClick={onDiscuss}>
          Discuss
        </Button>
      </div>

      {open && (
        <div id={`${id}-full`} className="mt-5 border-t border-line pt-5">
          {/* the numbers first, in one row */}
          <div className="grid grid-cols-1 gap-6 pb-6 sm:grid-cols-3">
            {check && <Crowdedness value={f.crowdedness} />}
            {f.feasibility.hoursNeeded > 0 && <div>
              <p className="text-xs text-fg-3">build time</p>
              <p className="mt-0.5 flex items-baseline gap-2">
                <span className="text-lg font-bold">{f.feasibility.hoursNeeded}h</span>
                <span className="text-sm text-fg-3">of your {hours}h</span>
                <span className={cn('text-xs', f.feasibility.fitsHoursAvailable ? 'text-ok' : 'text-warn')}>
                  {f.feasibility.fitsHoursAvailable ? 'fits' : 'tight'}
                </span>
              </p>
            </div>}
            {f.hackathonFit.length > 0 && (
              <div>
                <p className="text-xs text-fg-3">fit with the judging</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {f.hackathonFit.map((h) => {
                    const s = fitStrength(h.fit)
                    return (
                      <li key={h.criterion} className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <StatusDot tone={s === 'strong' ? 'ok' : s === 'weak' ? 'warn' : 'neutral'} />
                          <span className="truncate">{h.criterion}</span>
                        </span>
                        <span className="shrink-0 text-xs text-fg-3">{s}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="gap-x-10 md:columns-2">
            {cand?.statement && <Block label="the problem in full">{cand.statement}</Block>}
            <Block label="who">{f.who}</Block>
            <Block label="what they do today">{f.today}</Block>
            <Block label="why it is still unsolved">{f.whyUnsolved}</Block>
            {cand?.angleNote && <Block label="your angle">{cand.angleNote}</Block>}
            <Block label="what the judge sees in two minutes">{f.demoGoldenPath}</Block>
            <Block label="novelty">
              {f.noveltyNote}
              {check && check.similar.length > 0 && (
                <ul className="mt-1 text-xs text-fg-3">
                  {check.similar.slice(0, 4).map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-fg">
                        {s.name}
                      </a>
                      : {s.whatTheyDoDifferently}
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block label="build plan">{f.feasibility.notes}</Block>
            {f.hackathonFit.map((h) => (
              <Block key={h.criterion} label={`judging: ${h.criterion}`}>
                {h.fit}
              </Block>
            ))}
            {f.risks.length > 0 && (
              <Block label="risks">
                <ul className="flex flex-col gap-1">
                  {f.risks.map((r) => (
                    <li key={r} className="flex items-baseline gap-2">
                      <StatusDot tone="warn" /> {r}
                    </li>
                  ))}
                </ul>
              </Block>
            )}
            <Block label="why it ranked here">{f.whyThisRank}</Block>
          </div>

          {evidence.length > 0 && (
            <div className="pt-2">
              <p className="text-xs text-fg-3">evidence · click for details</p>
              <ul className="mt-1 border-t border-line">
                {evidence.map((e) => (
                  <EvidenceRow key={e.id} item={e} onOpen={onOpenEvidence} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </article>
  )
}

/* ------------------------------------------------------------------ the view */

export function Results({ run, outputs, onRun }: { run: RunMeta; outputs: Record<string, unknown>; onRun: (runId: string) => void }) {
  const navigate = useNavigate()
  const { refreshSelected, selected } = useShell()
  const [openEvidence, setOpenEvidence] = useState<EvidenceItem | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const chat = useProblemChat(run.id)
  const [chatOpen, setChatOpen] = useState(false)
  const [draft, setDraft] = useState('')

  const fin = FinalistsOutput.safeParse(outputs['08-finalists.json'])
  const nov = NoveltyOutput.safeParse(outputs['06-novelty.json'])
  const tour = TournamentOutput.safeParse(outputs['07-tournament.json'])
  const evidence = useMemo(() => {
    const m = new Map<string, EvidenceItem>()
    for (const [k, v] of Object.entries(outputs)) {
      if (!k.startsWith('03-lens-')) continue
      const p = LensOutput.safeParse(v)
      if (p.success) for (const item of p.data.items) m.set(item.id, item)
    }
    return m
  }, [outputs])

  if (!fin.success || !nov.success) return <p className="mt-8 text-sm text-err">The results files could not be read.</p>
  const candidates = new Map(nov.data.candidates.map((c) => [c.id, c]))
  const checks = new Map(nov.data.checks.map((c) => [c.candidateId, c]))
  const ratings = tour.success ? tour.data.ratings : {}
  const finalists = fin.data.finalists
  const rec = finalists.find((f) => f.recommended) ?? finalists[0]
  const ordered = [rec, ...finalists.filter((f) => f !== rec)]
  const selectedHere = selected?.runId === run.id ? selected.candidate.id : null

  const choose = async (candidateId: string, proposalId?: string) => {
    const id = proposalId ?? candidateId
    if (selectedHere === id) return navigate('/blueprint')
    setBusy(id)
    setError('')
    try {
      await finderApi.select(run.id, candidateId, proposalId)
      await refreshSelected()
      navigate('/blueprint')
    } catch (e) {
      setError(errorMessage(e))
      setBusy(null)
    }
  }
  const chooseProposal = (p: ChatProposal) => choose(p.baseCandidateId, p.id)
  const discuss = (title: string) => {
    if (!draft.trim()) setDraft(`About “${title}”: `)
    setChatOpen(true)
  }
  const chatCount = chat.chat?.messages.length ?? 0
  const ev = (ids: string[]) => ids.map((id) => evidence.get(id)).filter((e): e is EvidenceItem => !!e)

  return (
    <div className="mt-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm text-fg-2">
          {run.twist ? (
            <>
              <GitBranch size={14} strokeWidth={1.75} aria-hidden /> Twist ({TWISTS.find((t) => t.id === run.twist)?.label.toLowerCase()}) of an earlier run.
              {run.parentRunId && (
                <button type="button" className="underline decoration-line-strong underline-offset-4 hover:text-fg" onClick={() => onRun(run.parentRunId!)}>
                  Open the original
                </button>
              )}
            </>
          ) : (
            summaryLine(candidates.size, [...candidates.keys()].filter((id) => checks.has(id)).length, run.finishEarly)
          )}
        </p>
        <span className="flex items-center gap-2 text-xs text-fg-3">
          Not quite right?
          <Button size="sm" variant="ghost" icon={MessagesSquare} loading={chat.chat?.status === 'thinking'} onClick={() => setChatOpen(true)}>
            Talk it through{chatCount > 0 ? ` · ${chatCount}` : ''}
          </Button>
        </span>
      </div>

      {fin.data.viability && (
        <div className="mb-6">
          <Callout
            tone={fin.data.viability === 'real' ? 'ok' : fin.data.viability === 'crowded' ? 'warn' : 'err'}
            title={`Your problem looks ${fin.data.viability}`}
          >
            {fin.data.sharpenedStatement && <p>Sharpest version: {fin.data.sharpenedStatement}</p>}
            {fin.data.wedgeAngles.length > 0 && <p className="mt-1">Wedges to start with: {fin.data.wedgeAngles.join(' · ')}</p>}
          </Callout>
        </div>
      )}

      {error && <p className="mb-4 text-sm text-err" role="alert">{error}</p>}

      <div className="flex flex-col gap-4">
        {ordered.map((f, i) => (
          <FinalistCard
            key={f.candidateId}
            f={f}
            cand={candidates.get(f.candidateId)}
            check={checks.get(f.candidateId)}
            evidence={ev(f.topEvidenceIds)}
            hours={run.inputs.profile.hoursAvailable}
            best={i === 0}
            total={candidates.size}
            glow={FINALIST_GLOW[i % FINALIST_GLOW.length]}
            chosen={selectedHere === f.candidateId}
            busy={busy === f.candidateId}
            onChoose={() => choose(f.candidateId)}
            onDiscuss={() => discuss(statementOf(f, candidates.get(f.candidateId)))}
            onOpenEvidence={setOpenEvidence}
          />
        ))}
      </div>

      <section className="mt-10">
        <button type="button" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll} className="flex cursor-pointer items-center gap-1.5 text-sm text-fg-2 hover:text-fg">
          <ChevronDown size={14} strokeWidth={1.75} className={cn('transition-transform duration-[var(--dur-fast)]', !showAll && '-rotate-90')} aria-hidden />
          See all {nov.data.candidates.length} candidates
          {nov.data.dropped.length > 0 && <span className="text-fg-3"> · {nov.data.dropped.length} dropped as saturated</span>}
        </button>
        {showAll && (
          <AllCandidates
            candidates={nov.data.candidates}
            ratings={ratings}
            checks={nov.data.checks}
            onChoose={choose}
            busy={busy}
            finalistIds={new Set(finalists.map((f) => f.candidateId))}
          />
        )}
      </section>

      <EvidenceDrawer item={openEvidence} onClose={() => setOpenEvidence(null)} />
      <ProblemChat
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        handle={chat}
        draft={draft}
        setDraft={setDraft}
        titles={new Map(nov.data.candidates.map((c) => [c.id, c.title]))}
        chosenId={selectedHere}
        busyId={busy}
        onChoose={chooseProposal}
      />
    </div>
  )
}

function AllCandidates({
  candidates,
  ratings,
  checks,
  onChoose,
  busy,
  finalistIds,
}: {
  candidates: ProblemCandidate[]
  ratings: Record<string, number>
  checks: { candidateId: string; crowdedness: number }[]
  onChoose: (id: string) => void
  busy: string | null
  finalistIds: Set<string>
}) {
  const crowd = new Map(checks.map((c) => [c.candidateId, c.crowdedness]))
  const rows = [...candidates].sort((a, b) => (ratings[b.id] ?? 0) - (ratings[a.id] ?? 0))
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-line text-xs text-fg-3">
            <th className="pb-2 font-medium">candidate</th>
            <th className="w-20 pb-2 font-medium">generator</th>
            <th className="w-20 pb-2 text-right font-medium">rating</th>
            <th className="w-24 pb-2 text-right font-medium">crowdedness</th>
            <th className="w-20 pb-2 text-right font-medium">evidence</th>
            <th className="w-28 pb-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id} className="border-b border-line">
              <td className="py-2.5 pr-4">
                <p className="text-sm font-medium">
                  {c.title}
                  {finalistIds.has(c.id) && <span className="ml-2 text-xs font-normal text-fg-3">finalist</span>}
                </p>
                <p className="line-clamp-1 text-xs text-fg-3">{c.statement}</p>
              </td>
              <td className="py-2.5 font-mono text-xs text-fg-3">{c.source.generator}</td>
              <td className="py-2.5 text-right text-sm">{ratings[c.id] ? Math.round(ratings[c.id]) : '–'}</td>
              <td className="py-2.5 text-right text-sm">{crowd.get(c.id) ?? '–'}/5</td>
              <td className="py-2.5 text-right text-sm">{c.evidenceIds.length}</td>
              <td className="py-2.5 pl-4 text-right">
                <Button size="sm" variant="ghost" loading={busy === c.id} onClick={() => onChoose(c.id)}>
                  Choose
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-fg-3">Rating is the tournament Elo (start 1000). A dash means the candidate did not make the tournament.</p>
    </div>
  )
}
