// The finished blueprint, drawn for people: strategy, then the build plan.
// The same data is saved as BLUEPRINT.md for the coding agent.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Boxes, BrainCircuit, ChevronLeft, ChevronDown, ChevronRight, Cloud, Database, File, Folder, FolderOpen, KeyRound, Link2, FileText, Monitor, RotateCcw, Server, type LucideIcon } from 'lucide-react'
import type { BlueprintPlan, BlueprintStrategy, Milestone } from '../../../shared/blueprint/schemas'
import type { SelectedProblem } from '../../../shared/finder/schemas'
import { Button, SectionTitle, StatusDot, Tabs, Tooltip, type Tone } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { blueprintApi } from '../../lib/blueprint-api'
import { cn } from '../../lib/cn'
import { ArchitectureViewer } from './ArchitectureViewer'
import { ProblemBrief } from './ProblemBrief'

const hoursOf = (m: Milestone) => m.tasks.reduce((a, t) => a + t.hours, 0)
const fmtH = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)}h`

type TabId = 'strategy' | 'plan' | 'problem'

export function BlueprintView({
  selected,
  strategy,
  plan,
  briefPath,
  onRedraft,
}: {
  selected: SelectedProblem
  strategy: BlueprintStrategy
  plan: BlueprintPlan
  briefPath: string | null
  onRedraft: () => Promise<void>
}) {
  const [tab, setTab] = useState<TabId>('strategy')
  const [redrafting, setRedrafting] = useState(false)
  const team = selected.profile.teamSize
  const tasks = plan.milestones.flatMap((m) => m.tasks)
  const planHours = tasks.reduce((a, t) => a + t.hours, 0)
  const stats = [
    { label: `${strategy.features.filter((f) => f.priority === 'must').length} must-haves`, rgb: '116 214 150' },
    { label: `${plan.milestones.length} milestones`, rgb: '86 196 190' },
    { label: `${tasks.length} tasks`, rgb: '226 176 92' },
    { label: `${fmtH(planHours)} of work`, rgb: '120 164 222' },
    { label: `${team === 1 ? 'solo' : `team of ${team}`} · ${selected.profile.hoursAvailable}h`, rgb: null },
  ]

  return (
    <div className="mt-8">
      {/* hero: what we are building, washed with two faint corner tints */}
      <div
        className="grid grid-cols-1 gap-x-10 gap-y-6 rounded-lg border border-line p-6 shadow-hi sm:p-8 lg:grid-cols-[minmax(0,1fr)_320px]"
        style={{
          background:
            'radial-gradient(60% 90% at 0% 0%, rgb(116 214 150 / 0.07), transparent 70%), radial-gradient(50% 80% at 100% 100%, rgb(86 196 190 / 0.05), transparent 70%), var(--color-surface-1)',
        }}
      >
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-xs text-fg-3">
            <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: 'rgb(116 214 150 / 0.12)', color: 'rgb(116 214 150)' }}>
              Blueprint
            </span>
            <span>for {selected.hackathon.name}</span>
          </p>
          <h2 className="mt-4 text-xl font-black tracking-tight">{strategy.productName}</h2>
          <p className="mt-2 max-w-[62ch] text-lg text-fg-2">{strategy.pitch}</p>
          <ul className="mt-6 flex flex-wrap gap-2" aria-label="At a glance">
            {stats.map((x) => (
              <li key={x.label} className="inline-flex h-7 items-center gap-2 rounded-full border border-line bg-surface-2/60 px-3 text-xs text-fg-2">
                <span className="size-1.5 rounded-full" style={{ background: x.rgb ? `rgb(${x.rgb})` : 'var(--color-fg-3)' }} aria-hidden />
                {x.label}
              </li>
            ))}
          </ul>
        </div>
        <ReadyPanel hasBrief={!!briefPath} />
      </div>

      <Tabs
        className="mt-10"
        label="Blueprint sections"
        value={tab}
        onChange={(id) => setTab(id as TabId)}
        tabs={[
          { id: 'strategy', label: 'Strategy' },
          { id: 'plan', label: 'Build plan', count: tasks.length },
          { id: 'problem', label: 'Problem', count: selected.evidence.length },
        ]}
      />

      <div className="mt-8">
        {tab === 'strategy' && <StrategyTab strategy={strategy} />}
        {tab === 'plan' && <PlanTab plan={plan} />}
        {tab === 'problem' && <ProblemBrief selected={selected} />}
      </div>

      <div className="mt-12 flex items-center gap-3 border-t border-line pt-6">
        <Button
          size="sm"
          icon={RotateCcw}
          loading={redrafting}
          onClick={async () => {
            setRedrafting(true)
            try {
              await onRedraft()
            } finally {
              setRedrafting(false)
            }
          }}
        >
          Redraft from scratch
        </Button>
        <span className="text-xs text-fg-3">Replaces this blueprint. Uses 2 more agent calls.</span>
      </div>
    </div>
  )
}

const FILE_MANAGER = /Win/i.test(navigator.userAgent) ? 'Explorer' : /Mac/i.test(navigator.userAgent) ? 'Finder' : 'file manager'

/** The hand-off to the coding agent: what happens next, and a way to see the file. */
function ReadyPanel({ hasBrief }: { hasBrief: boolean }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const show = async () => {
    setBusy(true)
    setNote(null)
    try {
      await blueprintApi.reveal()
      setNote(`Opened in ${FILE_MANAGER}`)
    } catch (e) {
      setNote(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <aside className="flex flex-col self-start rounded-md border border-line bg-bg/40 p-4">
      <div className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-md" style={{ background: 'rgb(120 164 222 / 0.12)', color: 'rgb(120 164 222)' }}>
          <FileText size={15} strokeWidth={1.75} aria-hidden />
        </span>
        <h3 className="text-sm font-medium">Ready for the coding agent</h3>
      </div>
      <p className="mt-2 text-sm text-fg-2">The build step hands this plan to your coding agent, milestone by milestone.</p>
      {hasBrief && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button size="sm" icon={FolderOpen} loading={busy} onClick={show}>
            Show in {FILE_MANAGER}
          </Button>
          <span className="font-mono text-xs text-fg-3">BLUEPRINT.md</span>
        </div>
      )}
      {note && (
        <p className="mt-2 text-xs text-fg-3" role="status">
          {note}
        </p>
      )}
    </aside>
  )
}

/* ================================================================ strategy */

const SEVERITY_TONE: Record<'low' | 'medium' | 'high', Tone> = { low: 'neutral', medium: 'warn', high: 'err' }

function StrategyTab({ strategy: s }: { strategy: BlueprintStrategy }) {
  return (
    <div className="flex flex-col gap-12">
      <dl className="grid max-w-[880px] grid-cols-[140px_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
        <dt className="text-fg-3">Core insight</dt>
        <dd>{s.coreInsight}</dd>
        <dt className="text-fg-3">Winning angle</dt>
        <dd>{s.winningAngle}</dd>
        <dt className="text-fg-3">Built for</dt>
        <dd>{s.targetUser.who}</dd>
        <dt className="text-fg-3">The moment</dt>
        <dd>{s.targetUser.moment}</dd>
      </dl>

      <Scope features={s.features} />

      <JudgingPlan plan={s.judgingPlan} />

      <div className="grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
        <section aria-label="Risks">
          <SectionTitle meta={`${s.risks.length}`}>Risks</SectionTitle>
          <ul className="border-t border-line">
            {s.risks.map((r) => (
              <li key={r.risk} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
                <StatusDot tone={SEVERITY_TONE[r.severity]} className="mt-1.5" />
                <span className="min-w-0">
                  <span className="block text-sm">
                    {r.risk}
                    <span className="ml-2 text-xs text-fg-3">{r.severity}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-fg-2">{r.mitigation}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        {s.sponsorUse.length > 0 && (
          <section aria-label="Sponsors">
            <SectionTitle>Sponsor tech</SectionTitle>
            <ul className="border-t border-line">
              {s.sponsorUse.map((x) => (
                <li key={x.sponsor} className="border-b border-line py-3">
                  <span className="block text-sm font-medium">{x.sponsor}</span>
                  <span className="mt-0.5 block text-sm text-fg-2">{x.how}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}

/* ================================================================ judging */

const RING = ['116 214 150', '86 196 190', '226 176 92', '120 164 222', '217 124 106']

/** The judging plan as a judge's scorecard: each criterion with a ring showing its
 *  share of the score, biggest first, and the one thing in the demo that earns it. */
function JudgingPlan({ plan }: { plan: BlueprintStrategy['judgingPlan'] }) {
  const total = plan.reduce((a, j) => a + (j.weight ?? 0), 0)
  const rows = [...plan].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
  return (
    <section aria-label="Judging plan">
      <SectionTitle>Judging plan</SectionTitle>
      <div className="mx-auto max-w-[920px] rounded-lg border border-line bg-surface-1 px-6 py-8 shadow-hi sm:px-10">
        <p className="text-center text-xs tracking-label text-fg-3 uppercase">The judge&rsquo;s scorecard</p>
        <p className="mt-1 text-center text-xs text-fg-3">{total ? 'share of the score, and how the demo earns it' : 'no weights published: every criterion counts'}</p>
        <ol className="mt-8 grid grid-cols-1 gap-x-14 md:grid-cols-2">
          {rows.map((j, i) => {
            const share = total && j.weight !== null ? j.weight / total : null
            return (
              <li key={j.criterion} className="grid grid-cols-[56px_minmax(0,1fr)] items-start gap-x-4 border-b border-dotted border-fg-3/30 py-5">
                <Ring share={share} rgb={RING[i % RING.length]} />
                <span className="min-w-0">
                  <span className="block text-base font-medium">{j.criterion}</span>
                  <span className="mt-1 block text-sm text-fg-2">
                    <span className="text-fg-3 italic">Earned by </span>
                    {j.howWeScore}
                  </span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

/** A small donut: the arc is the criterion's share of the total score. */
function Ring({ share, rgb }: { share: number | null; rgb: string }) {
  const r = 22
  const c = 2 * Math.PI * r
  return (
    <span className="relative grid size-14 place-items-center" aria-label={share === null ? 'weight not given' : `${Math.round(share * 100)}% of the score`}>
      <svg viewBox="0 0 56 56" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="28" cy="28" r={r} fill="none" strokeWidth="4" stroke={`rgb(${rgb} / 0.14)`} />
        {share !== null && (
          <circle cx="28" cy="28" r={r} fill="none" strokeWidth="4" strokeLinecap="round" stroke={`rgb(${rgb})`} strokeDasharray={`${Math.max(0.02, share) * c} ${c}`} />
        )}
      </svg>
      <span className="text-sm font-bold tabular-nums" style={{ color: `rgb(${rgb})` }}>
        {share === null ? '–' : `${Math.round(share * 100)}%`}
      </span>
    </span>
  )
}

/* ================================================================ scope */

type Feature = BlueprintStrategy['features'][number]

/** Must = green, should = amber (the Finder's finalist family); cut is neutral grey. */
const TIER = {
  must: { label: 'Must have', rgb: '116 214 150', note: 'The demo fails without these' },
  should: { label: 'Should have', rgb: '226 176 92', note: 'Only if the must-haves land early' },
  cut: { label: 'Not building', rgb: '138 138 129', note: 'Left out on purpose' },
} as const

/** Scope as a menu: each feature a dish with a dotted leader to its hours, in three
 *  courses (must, if time allows, off the menu), */
function Scope({ features }: { features: Feature[] }) {
  const pick = (k: Feature['priority']) => features.filter((f) => f.priority === k)
  const must = pick('must')
  const should = pick('should')
  const cut = pick('cut')

  return (
    <section aria-label="Scope">
      <SectionTitle>Scope</SectionTitle>
      <div className="mx-auto max-w-[920px] rounded-lg border border-line bg-surface-1 px-6 py-8 shadow-hi sm:px-10">
        <p className="text-center text-xs tracking-label text-fg-3 uppercase">What we are building</p>
        <div className="mt-8 grid grid-cols-1 gap-x-14 gap-y-10 md:grid-cols-2">
          <Course tier="must" items={must} />
          <div className="flex flex-col gap-10">
            {should.length > 0 && <Course tier="should" items={should} />}
            {cut.length > 0 && <Course tier="cut" items={cut} />}
          </div>
        </div>

      </div>
    </section>
  )
}

const COURSE = {
  must: { title: 'Must have', note: 'the demo fails without these' },
  should: { title: 'If time allows', note: 'once the must-haves work' },
  cut: { title: 'Off the menu', note: 'left out on purpose' },
} as const

function Course({ tier, items }: { tier: Feature['priority']; items: Feature[] }) {
  const c = COURSE[tier]
  const rgb = TIER[tier].rgb
  const cut = tier === 'cut'
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-line" aria-hidden />
        <h3 className="text-sm font-bold tracking-tight" style={{ color: cut ? undefined : `rgb(${rgb})` }}>
          {c.title}
        </h3>
        <span className="h-px flex-1 bg-line" aria-hidden />
      </div>
      <p className="mt-1 text-center text-xs text-fg-3">{c.note}</p>
      <ul className="mt-5 flex flex-col gap-4">
        {items.map((f) => (
          <li key={f.name}>
            <div className="flex items-baseline gap-2">
              <span className={cn('text-base font-medium', cut && 'text-fg-3 line-through decoration-fg-3/60')}>{f.name}</span>
              <span className="min-w-6 flex-1 translate-y-[-3px] border-b border-dotted border-fg-3/50" aria-hidden />
              <span className={cn('text-sm tabular-nums', cut ? 'text-fg-3' : 'text-fg')}>{fmtH(f.hours)}</span>
            </div>
            <p className="mt-0.5 text-xs text-fg-3 italic">{f.why}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ================================================================ build plan */

function PlanTab({ plan }: { plan: BlueprintPlan }) {
  return (
    <div className="flex flex-col gap-12">
      <ArchitectureViewer spec={plan.architecture} />

      <Stack stack={plan.stack} />

      <Milestones milestones={plan.milestones} />

      {plan.dataModel.length > 0 && <DataModel entities={plan.dataModel} />}

      <div className="grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-2">
        <section aria-label="Setup">
          <SectionTitle meta={`${plan.setup.length} steps`}>Setup</SectionTitle>
          <Fold height={150} more={Math.max(0, plan.setup.length - 3)}>
            <ol className="flex flex-col">
              {plan.setup.map((x, i) => (
                <li key={i} className="relative grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0">
                  {i < plan.setup.length - 1 && <span className="absolute top-7 bottom-0 left-[13.5px] w-px bg-line-strong" aria-hidden />}
                  <span className="grid size-7 place-items-center rounded-full border border-line-strong bg-surface-2 text-xs font-medium tabular-nums">{i + 1}</span>
                  <code className="mt-0.5 block rounded-md border border-line bg-surface-1 px-3 py-1.5 font-mono text-xs leading-5 break-words text-fg-2">{x}</code>
                </li>
              ))}
            </ol>
          </Fold>
        </section>
        <section aria-label="Rules for the coding agent">
          <SectionTitle meta={`${plan.agentRules.length} rules`}>Rules for the coding agent</SectionTitle>
          <Fold height={170} more={Math.max(0, plan.agentRules.length - 4)}>
            <ol className="flex flex-col">
              {plan.agentRules.map((x, i) => (
                <li key={i} className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 border-b border-dotted border-fg-3/30 py-2.5 first:pt-0 last:border-b-0">
                  <span className="font-mono text-xs leading-5 text-fg-3 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                  <span className="text-sm text-fg-2">{x}</span>
                </li>
              ))}
            </ol>
          </Fold>
        </section>
      </div>

      <section aria-label="File tree">
        <SectionTitle meta={`${plan.fileTree.length} paths`}>Files</SectionTitle>
        <FileTree paths={plan.fileTree} />
      </section>

      {plan.openQuestions.length > 0 && (
        <section aria-label="Open questions" className="max-w-[880px]">
          <SectionTitle meta="decide before or during the build">Open questions</SectionTitle>
          <ul className="border-t border-line">
            {plan.openQuestions.map((x, i) => (
              <li key={i} className="border-b border-line py-2 text-sm">
                {x}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

/* Each layer gets a generic icon for what it does and a faint colour of its own,
   from the same family as the Finder's finalist cards (no purple, kept subtle). */
const LAYER: Record<BlueprintPlan['stack'][number]['layer'], { icon: LucideIcon; label: string; rgb: string }> = {
  frontend: { icon: Monitor, label: 'Interface', rgb: '86 196 190' },
  backend: { icon: Server, label: 'Server', rgb: '226 176 92' },
  data: { icon: Database, label: 'Data', rgb: '116 214 150' },
  ai: { icon: BrainCircuit, label: 'AI', rgb: '217 124 106' },
  infra: { icon: Cloud, label: 'Hosting', rgb: '120 164 222' },
  other: { icon: Boxes, label: 'Tooling', rgb: '170 170 160' },
}

/** A short purpose line: the plan's own `purpose`, or the first clause of `why` for older plans. */
const purposeOf = (x: BlueprintPlan['stack'][number]) => x.purpose ?? x.why.split(/[.;:,–—(]/)[0].trim()

function Stack({ stack }: { stack: BlueprintPlan['stack'] }) {
  return (
    <section aria-label="Stack">
      <SectionTitle meta={`${stack.length} parts`}>Stack</SectionTitle>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stack.map((x) => {
          const l = LAYER[x.layer]
          return (
            <li key={x.layer + x.choice} className="min-w-0">
              <Tooltip content={<span className="block max-w-[36ch]">{x.why}</span>} placement="bottom" className="flex h-full w-full">
                <div className="tech-tile flex h-full w-full items-start gap-3 p-3" style={{ '--tint': l.rgb } as CSSProperties}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-md" style={{ background: `rgb(${l.rgb} / 0.12)`, color: `rgb(${l.rgb})` }}>
                    <l.icon size={18} strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium" title={x.choice}>
                      {x.choice}
                    </span>
                    <span className="block text-xs text-fg-2">{purposeOf(x)}</span>
                    <span className="mt-1 block text-xs text-fg-3">
                      {l.label}
                      {x.sponsor && <> · sponsor {x.sponsor}</>}
                    </span>
                  </span>
                </div>
              </Tooltip>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Milestones as a horizontal track in build order: a numbered rail on top, one card
 *  per milestone below it, scrolled sideways (arrows, trackpad or drag-scroll). Task
 *  details, files and acceptance checks stay in BLUEPRINT.md for the coding agent. */
function Milestones({ milestones }: { milestones: Milestone[] }) {
  const total = milestones.reduce((a, m) => a + hoursOf(m), 0) || 1
  const starts = milestones.map((_, i) => milestones.slice(0, i).reduce((a, m) => a + hoursOf(m), 0))
  const track = useRef<HTMLOListElement>(null)
  const [edge, setEdge] = useState({ start: true, end: false })

  const onScroll = useCallback(() => {
    const el = track.current
    if (!el) return
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 })
  }, [])
  useEffect(() => {
    onScroll()
    window.addEventListener('resize', onScroll)
    return () => window.removeEventListener('resize', onScroll)
  }, [onScroll])

  const page = (dir: 1 | -1) => {
    const el = track.current
    if (el) el.scrollBy({ left: dir * Math.max(320, el.clientWidth * 0.8), behavior: 'smooth' })
  }

  return (
    <section aria-label="Milestones">
      <div className="mb-3 flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium">Milestones</h2>
        <span className="flex items-center gap-3">
          <span className="text-xs text-fg-3">
            {milestones.length} stops · {fmtH(total)} of work
          </span>
          <span className="flex gap-0.5">
            <Button size="sm" variant="ghost" iconOnly icon={ChevronLeft} aria-label="Earlier milestones" disabled={edge.start} onClick={() => page(-1)} />
            <Button size="sm" variant="ghost" iconOnly icon={ChevronRight} aria-label="Later milestones" disabled={edge.end} onClick={() => page(1)} />
          </span>
        </span>
      </div>
      <ol
        ref={track}
        onScroll={onScroll}
        className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-1 pb-2"
        aria-label="Milestones in build order"
      >
        {milestones.map((m, i) => {
          const h = hoursOf(m)
          const last = i === milestones.length - 1
          return (
            <li key={m.id} className="flex w-[300px] shrink-0 snap-start flex-col">
              {/* the rail: a numbered stop, joined to the next one */}
              <div className="mb-3 flex items-center gap-2" aria-hidden>
                <span className="grid size-6 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-2 text-xs font-medium text-fg">{i + 1}</span>
                <span className="text-xs text-fg-3">
                  hour {fmtH(starts[i]).slice(0, -1)}–{fmtH(starts[i] + h).slice(0, -1)}
                </span>
                {!last && <span className="ml-1 h-px flex-1 bg-line-strong" />}
              </div>
              <article className="flex flex-1 flex-col rounded-md border border-line bg-surface-1 p-4 shadow-hi">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="min-w-0 text-base font-bold tracking-tight">{m.name}</h3>
                  <span className="shrink-0 text-xs text-fg-3">{fmtH(h)}</span>
                </div>
                {/* where this stop sits on the whole build */}
                <span className="relative mt-2 block h-1 rounded-full bg-surface-3" aria-hidden>
                  <span className="absolute inset-y-0 rounded-full bg-fg-2" style={{ left: `${(starts[i] / total) * 100}%`, width: `max(4px, ${(h / total) * 100}%)` }} />
                </span>
                <p className="mt-3 text-sm text-fg-2">{m.goal}</p>
                <ul className="mt-4 flex flex-col gap-1.5">
                  {m.tasks.map((t) => (
                    <li key={t.id} className="grid grid-cols-[14px_minmax(0,1fr)] items-baseline gap-x-2 text-sm" title={t.detail}>
                      <span className="size-2.5 translate-y-px rounded-xs border border-fg-3" aria-hidden />
                      <span className="min-w-0">{t.title}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Shows the first part of a long list, fading out at the bottom, with Read more to open it fully. */
function Fold({ children, more, height = 210 }: { children: ReactNode; more: number; height?: number }) {
  const inner = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [full, setFull] = useState(height)
  const [needed, setNeeded] = useState(false)
  useEffect(() => {
    const el = inner.current
    if (!el) return
    const measure = () => {
      setFull(el.scrollHeight)
      setNeeded(el.scrollHeight > height + 24)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [height])
  const closed = needed && !open
  const fade = closed ? 'linear-gradient(to bottom, #000 45%, transparent)' : undefined
  return (
    <div>
      <div
        className="overflow-hidden transition-[max-height] duration-[var(--dur-slow)] ease-out"
        style={{ maxHeight: needed ? (open ? full : height) : undefined, maskImage: fade, WebkitMaskImage: fade }}
      >
        <div ref={inner}>{children}</div>
      </div>
      {needed && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-md py-1 pr-2 text-sm font-medium text-fg-2 hover:text-fg"
        >
          <ChevronDown size={14} strokeWidth={2} className={cn('transition-transform', open && 'rotate-180')} aria-hidden />
          {open ? 'Show less' : `Read more${more > 0 ? ` · ${more} more` : ''}`}
        </button>
      )}
    </div>
  )
}

type Entity = BlueprintPlan['dataModel'][number]

/** "parsed (json)" / "status: open|done" / "title" -> name and an optional type. */
function splitField(f: string) {
  const m = /^\s*([^:(]+?)\s*(?:\(([^)]*)\)|:\s*(.+))?\s*$/.exec(f)
  return { name: (m?.[1] ?? f).trim(), type: (m?.[2] ?? m?.[3] ?? '').trim() || null }
}

const DB_BLUE = '120 164 222'

/** The data model as database tables: one per entity, keys marked, and fields that
 *  point at another entity ("requestId") linked to it; hovering one lights up its table.
 *  The entity notes stay in BLUEPRINT.md. */
function DataModel({ entities }: { entities: Entity[] }) {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '')
  const byKey = new Map(entities.map((e) => [norm(e.entity), e.entity]))
  const refOf = (name: string) => {
    const m = /^(.+?)_?id$/i.exec(name)
    return m ? (byKey.get(norm(m[1])) ?? null) : null
  }
  const [hover, setHover] = useState<string | null>(null)
  // Every table is as tall as the longest one, up to 8 rows; longer ones scroll inside.
  const listH = Math.min(8, Math.max(...entities.map((e) => e.fields.length))) * 24 + 8

  return (
    <section aria-label="Data model">
      <SectionTitle meta={`${entities.length} ${entities.length === 1 ? 'table' : 'tables'}`}>Data model</SectionTitle>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {entities.map((e) => (
          <li
            key={e.entity}
            className="overflow-hidden rounded-md border bg-surface-1 shadow-hi transition-colors duration-[var(--dur-fast)]"
            style={{ borderColor: hover === e.entity ? `rgb(${DB_BLUE} / 0.6)` : 'var(--color-line)' }}
          >
            <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-3 py-2">
              <Database size={14} strokeWidth={1.75} style={{ color: `rgb(${DB_BLUE})` }} aria-hidden />
              <h3 className="min-w-0 flex-1 truncate text-sm font-bold tracking-tight">{e.entity}</h3>
              <span className="text-xs text-fg-3">{e.fields.length} fields</span>
            </div>
            <ul className="overflow-y-auto py-1 font-mono text-xs" style={{ height: listH }}>
              {e.fields.map((raw) => {
                const f = splitField(raw)
                const key = /^id$/i.test(f.name)
                const ref = key ? null : refOf(f.name)
                return (
                  <li
                    key={raw}
                    className={cn('flex items-center gap-2 px-3 py-1', ref && 'hover:bg-surface-2')}
                    onMouseEnter={ref ? () => setHover(ref) : undefined}
                    onMouseLeave={ref ? () => setHover(null) : undefined}
                  >
                    <span className="grid w-3.5 shrink-0 place-items-center" aria-hidden>
                      {key ? (
                        <KeyRound size={12} strokeWidth={2} style={{ color: 'rgb(226 176 92)' }} />
                      ) : ref ? (
                        <Link2 size={12} strokeWidth={2} style={{ color: `rgb(${DB_BLUE})` }} />
                      ) : null}
                    </span>
                    <span className={cn('min-w-0 truncate', key ? 'text-fg' : 'text-fg-2')}>{f.name}</span>
                    <span className="flex-1" />
                    {ref ? (
                      <span className="shrink-0" style={{ color: `rgb(${DB_BLUE})` }}>
                        → {ref}
                      </span>
                    ) : (
                      f.type && <span className="shrink-0 text-fg-3">{f.type}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  )
}

type TreeNode = { name: string; path: string; dir: boolean; children: TreeNode[] }

/** Paths -> a tree, adding the folders a path implies (data/options.csv -> data/), folders first. */
function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', dir: true, children: [] }
  for (const raw of paths) {
    const p = raw.replace(/\\/g, '/').replace(/^\.\//, '')
    const parts = p.replace(/\/$/, '').split('/').filter(Boolean)
    let at = root
    parts.forEach((name, i) => {
      const dir = i < parts.length - 1 || p.endsWith('/')
      let next = at.children.find((c) => c.name === name)
      if (!next) {
        next = { name, path: parts.slice(0, i + 1).join('/'), dir, children: [] }
        at.children.push(next)
      }
      next.dir ||= dir
      at = next
    })
  }
  const sort = (n: TreeNode) => {
    n.children.sort((x, y) => Number(y.dir) - Number(x.dir) || x.name.localeCompare(y.name))
    n.children.forEach(sort)
  }
  sort(root)
  return root.children
}

/** The planned files as a quiet tree: loose root files first, then each top-level
 *  folder in its own column. Folders open and close; guide lines show depth. */
function FileTree({ paths }: { paths: string[] }) {
  const top = buildTree(paths)
  const rootFiles = top.filter((n) => !n.dir)
  const folders = top.filter((n) => n.dir)
  return (
    <div className="rounded-md border border-line bg-surface-1 p-4 shadow-hi">
      <div className="columns-1 gap-8 sm:columns-2 lg:columns-3 2xl:columns-4">
        {rootFiles.length > 0 && (
          <ul className="mb-4 break-inside-avoid">
            {rootFiles.map((n) => (
              <TreeRow key={n.path} node={n} />
            ))}
          </ul>
        )}
        {folders.map((n) => (
          <ul key={n.path} className="mb-4 break-inside-avoid">
            <TreeRow node={n} />
          </ul>
        ))}
      </div>
    </div>
  )
}

function TreeRow({ node }: { node: TreeNode }) {
  const [open, setOpen] = useState(true)
  if (!node.dir)
    return (
      <li className="flex h-6 items-center gap-2 text-fg-3">
        <File size={13} strokeWidth={1.75} className="shrink-0 opacity-70" aria-hidden />
        <span className="truncate font-mono text-xs" title={node.path}>
          {node.name}
        </span>
      </li>
    )
  const Icon = open ? FolderOpen : Folder
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex h-6 w-full cursor-pointer items-center gap-2 rounded-sm text-left text-fg-2 hover:text-fg"
      >
        <Icon size={13} strokeWidth={1.75} className="shrink-0" aria-hidden />
        <span className="truncate font-mono text-xs font-medium">{node.name}</span>
        {!open && node.children.length > 0 && <span className="text-xs text-fg-3">{node.children.length}</span>}
      </button>
      {open && node.children.length > 0 && (
        <ul className="ml-[6px] border-l border-line pl-3">
          {node.children.map((c) => (
            <TreeRow key={c.path} node={c} />
          ))}
        </ul>
      )}
    </li>
  )
}
