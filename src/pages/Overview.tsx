import { Link } from 'react-router'
import { ArrowRight, Compass } from 'lucide-react'
import {
  EmptyState,
  Numeral,
  Page,
  PageHeader,
  PageSkeleton,
  RailNode,
  ScoreBar,
  SectionTitle,
  StatusDot,
} from '../components/ui'
import { cn } from '../lib/cn'
import { useDemoState } from '../lib/demo-state'
import { formatRemaining, useNow } from '../lib/hooks'
import { deadlineLabel, hackathon } from '../mock/hackathon'
import { pipeline, STATUS_LABEL } from '../mock/pipeline'
import { activity } from '../mock/submission'
import { rubric, weightedScore } from '../mock/workspace'

const STAGE_NOTE: Record<string, string> = {
  intake: '5 criteria · 4 prizes · 31h available',
  finder: 'Evidence-backed problem: 1 recommended + 2 alternatives',
  blueprint: 'Analysis, strategy and build plan (next)',
  'demo-deck': 'Unlocks after Blueprint',
  judge: 'Unlocks after Demo & Deck',
  submission: `Closes ${deadlineLabel}`,
}

export default function Overview() {
  const state = useDemoState()
  const now = useNow()
  const doneCount = pipeline.filter((s) => s.status === 'done').length

  return (
    <Page>
      {state === 'loading' ? (
        <PageSkeleton />
      ) : (
        <>
          <PageHeader
            eyebrow="overview"
            title={hackathon.name}
            description={hackathon.theme}
            meta={
              <>
                <span>
                  {doneCount} of {pipeline.length} modules done
                </span>
                <span>team of 3</span>
                <span className="font-mono">floodline</span>
              </>
            }
          />

          {state === 'empty' ? (
            <div className="mt-8 max-w-[720px]">
              <EmptyState
                icon={Compass}
                title="Nothing to show yet"
                description="Paste the hackathon's rules page into Intake. Everything here, from rubric coverage to the next action, comes from it."
                action={
                  <Link to="/intake" className="btn btn-primary btn-sm">
                    Start intake
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
              {/* left: next action (focal) + pipeline + activity */}
              <div className="min-w-0">
                <section aria-labelledby="next-action" className="card relative overflow-hidden px-6 py-6">
                  <p className="text-xs text-fg-3">next action · Finder</p>
                  <h2 id="next-action" className="mt-2 text-xl font-bold tracking-tight">
                    Find the problem worth 48 hours
                  </h2>
                  <p className="mt-2 max-w-[56ch] text-base text-fg-2">
                    The Finder researches real complaints, sponsor gaps and past projects, then gives you one recommended
                    problem and two alternatives, each backed by evidence.
                  </p>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <Link to="/finder" className="btn btn-primary">
                      Open the Finder <ArrowRight size={16} strokeWidth={1.75} aria-hidden />
                    </Link>
                    <span className="text-xs text-fg-3">uses your own agent · a quick run is about 30 calls</span>
                  </div>
                </section>

                <section className="mt-10" aria-labelledby="pipeline-h">
                  <SectionTitle meta={`${doneCount} of ${pipeline.length}`}>
                    <span id="pipeline-h">Pipeline</span>
                  </SectionTitle>
                  <ol className="border-t border-line">
                    {pipeline.map((s, i) => (
                      <li key={s.id}>
                        <Link
                          to={s.path}
                          className="grid grid-cols-[24px_32px_minmax(0,180px)_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2"
                        >
                          <span className="grid place-items-center">
                            <RailNode status={s.status} />
                          </span>
                          <span className="text-xs text-fg-3">{String(i + 1).padStart(2, '0')}</span>
                          <span
                            className={cn(
                              'truncate text-sm font-medium',
                              s.status === 'locked' ? 'text-fg-3' : 'text-fg',
                            )}
                          >
                            {s.label}
                          </span>
                          <span className="truncate text-sm text-fg-2">{STAGE_NOTE[s.id]}</span>
                          <span className="pr-2 text-xs text-fg-3">{STATUS_LABEL[s.status]}</span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="mt-10" aria-labelledby="activity-h">
                  <SectionTitle meta="today">
                    <span id="activity-h">Recent activity</span>
                  </SectionTitle>
                  <ul className="flex flex-col">
                    {activity.map((a) => (
                      <li key={a.t + a.text} className="grid grid-cols-[48px_16px_minmax(0,1fr)] items-baseline gap-x-2 py-1.5">
                        <span className="font-mono text-xs text-fg-3">{a.t}</span>
                        <StatusDot tone={a.who === 'agent' ? 'neutral' : 'ok'} className="self-center" />
                        <span className="text-sm text-fg-2">
                          {a.text}
                          {a.who === 'agent' && <span className="text-fg-3"> · agent</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* right: score (the one accent figure), rubric, clock */}
              <aside className="flex min-w-0 flex-col gap-10">
                <section aria-labelledby="score-h">
                  <p id="score-h" className="text-xs text-fg-3">
                    projected score
                  </p>
                  <p className="mt-1">
                    <Numeral value={weightedScore} decimals={1} accent />
                    <span className="text-lg font-bold text-fg-3"> /10</span>
                  </p>
                  <p className="mt-1 text-xs text-fg-3">from Judge Simulator, weighted by the rubric</p>
                  <div className="mt-6 flex flex-col gap-3">
                    <SectionTitle meta="coverage">Rubric</SectionTitle>
                    {rubric.map((r) => (
                      <ScoreBar key={r.criterion} label={r.criterion} hint={`${r.weight}%`} value={r.score} />
                    ))}
                  </div>
                </section>

                <section aria-labelledby="clock-h" className="border-t border-line pt-6">
                  <SectionTitle meta={`ends ${deadlineLabel}`}>
                    <span id="clock-h">Milestones</span>
                  </SectionTitle>
                  <ul className="flex flex-col">
                    {hackathon.milestones.map((m) => {
                      const at = hackathon.startsAt + m.hour * 3_600_000
                      const passed = at <= now
                      return (
                        <li key={m.label} className="flex items-baseline justify-between border-t border-line py-2 text-sm">
                          <span className={passed ? 'text-fg-3 line-through' : 'text-fg-2'}>{m.label}</span>
                          <span className="text-fg-3">{passed ? 'passed' : `in ${formatRemaining(at - now)}`}</span>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              </aside>
            </div>
          )}
        </>
      )}
    </Page>
  )
}
