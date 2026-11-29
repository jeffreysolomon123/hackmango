import { useState } from 'react'
import { Presentation } from 'lucide-react'
import { Button, Checkbox, EmptyState, Page, PageHeader, PageSkeleton, SectionTitle, Tabs } from '../components/ui'
import { cn } from '../lib/cn'
import { useDemoState } from '../lib/demo-state'
import { backupChecklist, demoLimitSec, script, slides } from '../mock/demo'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function DemoDeck() {
  const state = useDemoState()
  const [tab, setTab] = useState('script')
  const [checks, setChecks] = useState(backupChecklist.map((c) => c.done))
  const total = script.reduce((a, s) => a + s.sec, 0)
  const over = total > demoLimitSec
  // Start time of each section, for the "at" column.
  const starts = script.map((_, i) => script.slice(0, i).reduce((a, s) => a + s.sec, 0))

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 05"
        title="Demo & Deck"
        description="A demo script timed to the second, the slides that support it, and a backup video in case the Wi-Fi dies."
        meta={<span>preview: unlocks after Build Plan</span>}
      />

      {state === 'loading' ? (
        <div className="mt-8">
          <PageSkeleton rows={7} />
        </div>
      ) : state === 'empty' ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={Presentation}
            title="No demo script yet"
            description="Drafted from the strategy and build plan once the first slice is demoable. Usually around hour 30."
            action={
              <Button variant="primary" size="sm">
                Draft script now
              </Button>
            }
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
          <div className="min-w-0">
            {/* focal: run time against the limit */}
            <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
              <div>
                <p className="text-xs text-fg-3">run time</p>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="text-display font-black tracking-tight text-accent">{mmss(total)}</span>
                  <span className="text-lg font-bold text-fg-3">/ {mmss(demoLimitSec)}</span>
                </p>
              </div>
              {/* the script as one proportional bar: each section's share of the limit */}
              <div className="w-full max-w-[420px]">
                <div className="flex h-2 gap-0.5" aria-hidden>
                  {script.map((s) => (
                    <span key={s.title} className="h-full bg-fg-3" style={{ width: `${(s.sec / demoLimitSec) * 100}%` }} />
                  ))}
                </div>
                <p className={cn('mt-2 text-xs', over ? 'text-err' : 'text-fg-3')}>
                  {over ? `${total - demoLimitSec}s over the limit` : `${demoLimitSec - total}s spare`}
                </p>
              </div>
            </div>

            <Tabs
              className="mt-6"
              label="Demo"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'script', label: 'Script', count: script.length },
                { id: 'slides', label: 'Slides', count: slides.length },
              ]}
            />

            {tab === 'script' ? (
              <table className="mt-2 w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line text-xs text-fg-3">
                    <th className="w-16 py-2 font-medium">at</th>
                    <th className="w-28 py-2 font-medium">section</th>
                    <th className="py-2 font-medium">show</th>
                    <th className="py-2 font-medium">say</th>
                    <th className="w-12 py-2 text-right font-medium">sec</th>
                  </tr>
                </thead>
                <tbody>
                  {script.map((s, i) => {
                    return (
                      <tr key={s.title} className="border-b border-line align-top">
                        <td className="py-3 font-mono text-xs text-fg-3">{mmss(starts[i])}</td>
                        <td className="py-3 pr-4 text-sm font-medium">{s.title}</td>
                        <td className="py-3 pr-4 text-sm text-fg-2">{s.show}</td>
                        <td className="py-3 pr-4 text-sm">“{s.say}”</td>
                        <td className="py-3 text-right text-sm text-fg-2">{s.sec}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            ) : (
              <ol className="mt-2">
                {slides.map((s, i) => (
                  <li key={s.title} className="grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-4 border-b border-line py-3">
                    <span className="text-xs text-fg-3">{String(i + 1).padStart(2, '0')}</span>
                    <span className="text-sm font-medium">{s.title}</span>
                    <span className="text-sm text-fg-2">{s.note}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <aside className="min-w-0">
            <SectionTitle meta={`${checks.filter(Boolean).length} of ${checks.length}`}>Backup video</SectionTitle>
            <ul className="border-t border-line">
              {backupChecklist.map((c, i) => (
                <li key={c.item} className="border-b border-line py-2.5">
                  <Checkbox checked={checks[i]} onChange={(v) => setChecks((x) => x.map((y, j) => (j === i ? v : y)))}>
                    <span className={cn('text-sm', checks[i] ? 'text-fg-3 line-through' : 'text-fg')}>{c.item}</span>
                  </Checkbox>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-fg-3">
              Record it after the final dry run, not before. Judges accept a video when the live demo fails; most events
              require one anyway.
            </p>
          </aside>
        </div>
      )}
    </Page>
  )
}
