import { Link } from 'react-router'
import { AlertTriangle, CalendarClock } from 'lucide-react'
import { Button, Callout, EmptyState, Page, PageHeader, PageSkeleton, SectionTitle, Tooltip } from '../components/ui'
import { cn } from '../lib/cn'
import { useDemoState } from '../lib/demo-state'
import { useNow } from '../lib/hooks'
import { scope, scopeGuard, slices, type Slice } from '../mock/build'
import { hackathon } from '../mock/hackathon'

const FROM = 12 // the timeline starts at hour 12; earlier hours were intake and mining
const TO = 48
const pct = (h: number) => `${((h - FROM) / (TO - FROM)) * 100}%`

const BAR: Record<Slice['status'], string> = {
  done: 'bg-fg-3',
  current: 'bg-fg-2',
  next: 'border border-line-strong bg-surface-2',
  rest: 'border border-dashed border-line-strong',
  buffer: 'border border-dashed border-fg-3',
}

export default function BuildPlan() {
  const state = useDemoState()
  const totals = {
    must: scope.must.reduce((a, x) => a + x.est, 0),
    should: scope.should.reduce((a, x) => a + x.est, 0),
    cut: scope.cut.reduce((a, x) => a + x.est, 0),
  }

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 04"
        title="Build Plan"
        description="Time-boxed slices from now to code freeze. Every slice ends with something you can demo."
        meta={
          <>
            <span>{scopeGuard.available}h to code freeze</span>
            <span>{totals.must}h of must-haves</span>
            <span>preview: unlocks when strategy is locked</span>
          </>
        }
      />
      {state === 'loading' ? (
        <div className="mt-8">
          <PageSkeleton rows={6} />
        </div>
      ) : state === 'empty' ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={CalendarClock}
            title="No plan yet"
            description="The build plan is generated from the locked strategy: its features become slices, its cut list stays cut."
            action={
              <Link to="/strategist" className="btn btn-primary btn-sm">
                Lock in the strategy
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <div className="mt-8">
            <Callout
              tone="warn"
              icon={AlertTriangle}
              title={`Buffer is ${scopeGuard.buffer}h, below your ${scopeGuard.minBuffer}h minimum`}
              action={<Button size="sm">Apply suggestion</Button>}
            >
              Must-haves need {scopeGuard.needed}h; {scopeGuard.available}h remain before code freeze. {scopeGuard.suggestion}
            </Callout>
          </div>

          {/* focal: the timeline */}
          <section className="mt-10" aria-label="Timeline">
            <SectionTitle meta="hover a slice for exact hours">Timeline</SectionTitle>
            <TimelineWithBars />
          </section>

          <section className="mt-12 grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)]">
            {(
              [
                ['must', 'Must have', 'text-fg'],
                ['should', 'Should have', 'text-fg-2'],
                ['cut', 'Cut', 'text-fg-3 line-through'],
              ] as const
            ).map(([key, label, tone]) => (
              <div key={key}>
                <SectionTitle meta={`${totals[key]}h`}>{label}</SectionTitle>
                <ul className="border-t border-line">
                  {scope[key].map((x) => (
                    <li key={x.item} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
                      <span className={cn('min-w-0 text-sm', tone)}>{x.item}</span>
                      <span className="shrink-0 text-xs text-fg-3">{x.est}h</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      )}
    </Page>
  )
}

/** Timeline rows with bars placed on the hour axis, plus a full-height now line. */
function TimelineWithBars() {
  const now = useNow()
  const nowH = (now - hackathon.startsAt) / 3_600_000
  const ticks = Array.from({ length: (TO - FROM) / 6 + 1 }, (_, i) => FROM + i * 6)

  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-x-6">
      <div />
      <div className="relative h-6 border-b border-line">
        {ticks.map((h) => (
          <span
            key={h}
            className={cn('absolute bottom-1.5 text-xs text-fg-3', h === FROM ? '' : h === TO ? '-translate-x-full' : '-translate-x-1/2')}
            style={{ left: pct(h) }}
          >
            {String(h).padStart(2, '0')}h
          </span>
        ))}
      </div>

      <div className="col-span-2 grid grid-cols-subgrid">
        <div>
          {slices.map((s) => (
            <div key={s.name} className="flex h-14 min-w-0 flex-col justify-center border-b border-line">
              <span className={cn('truncate text-sm font-medium', s.status === 'rest' && 'text-fg-3')}>{s.name}</span>
              <span className="truncate text-xs text-fg-3">{s.output}</span>
            </div>
          ))}
        </div>
        <div className="relative">
          {ticks.map((h) => (
            <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: pct(h) }} aria-hidden />
          ))}
          {slices.map((s, i) => (
            <div key={s.name} className="absolute right-0 left-0 h-14 border-b border-line" style={{ top: i * 56 }}>
              <div
                className="absolute top-1/2 -translate-y-1/2"
                style={{ left: pct(s.start), width: `calc(${pct(s.end)} - ${pct(s.start)} - 2px)` }}
              >
                <Tooltip content={`${s.name} · h${s.start}–h${s.end}`} className="flex w-full">
                  <span
                    tabIndex={0}
                    className={cn(
                      'flex h-7 w-full items-center rounded-sm px-2 text-xs font-medium',
                      BAR[s.status],
                      s.status === 'current' ? 'text-bg' : 'text-fg-2',
                    )}
                  >
                    <span className="truncate">{s.end - s.start}h</span>
                  </span>
                </Tooltip>
              </div>
            </div>
          ))}
          <span className="absolute top-0 -bottom-6 z-10 w-px bg-accent" style={{ left: pct(nowH) }} aria-hidden />
          <span className="absolute -bottom-6 z-10 ml-1.5 text-xs font-bold text-accent" style={{ left: pct(nowH) }}>
            now
          </span>
          <div style={{ height: slices.length * 56 }} />
          <div className="h-6" />
        </div>
      </div>
    </div>
  )
}

