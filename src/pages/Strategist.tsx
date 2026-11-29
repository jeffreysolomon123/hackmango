import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, Compass, Lock, LockOpen, ShieldCheck } from 'lucide-react'
import {
  Button,
  EmptyState,
  Modal,
  Page,
  PageHeader,
  PageSkeleton,
  ScoreBar,
  SectionTitle,
  StatusDot,
} from '../components/ui'
import { useDemoState } from '../lib/demo-state'
import { strategy } from '../mock/strategy'

const usd = (n: number) => `$${n.toLocaleString('en-US')}`

export default function Strategist() {
  const state = useDemoState()
  const [locked, setLocked] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const coverage =
    strategy.mapping.reduce((a, m) => a + m.coverage * m.weight, 0) / strategy.mapping.reduce((a, m) => a + m.weight, 0)

  if (state === 'loading')
    return (
      <Page>
        <PageSkeleton />
      </Page>
    )

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 03"
        title="Strategist"
        description="Turns the picked problem into an angle judges will score well, and decides what not to build."
        meta={
          <>
            <span>problem #1 · flood alerts</span>
            <span>{locked ? 'locked 12:58' : 'draft · updated 12:41'}</span>
          </>
        }
      />

      {state === 'empty' ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={Compass}
            title="Pick a problem first"
            description="The strategist works from one picked problem. Pick one in Problem Miner and the draft appears here."
            action={
              <Link to="/problem-miner" className="btn btn-primary btn-sm">
                Go to Problem Miner
              </Link>
            }
          />
        </div>
      ) : (
        <>
          {/* focal: the angle + lock-in */}
          <section className="mt-10 grid grid-cols-1 items-end gap-x-12 gap-y-6 border-b border-line pb-10 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <p className="text-xs text-fg-3">winning angle · {strategy.projectName}</p>
              <h2 className="mt-2 max-w-[30ch] text-xl font-black tracking-tight">{strategy.angle}</h2>
              <p className="mt-4 max-w-[64ch] text-base text-fg-2">{strategy.angleDetail}</p>
            </div>
            <div className="flex flex-col items-start gap-2 lg:items-end">
              {locked ? (
                <>
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <Lock size={16} strokeWidth={1.75} aria-hidden /> Strategy locked
                  </span>
                  <div className="flex gap-2">
                    <Button variant="ghost" size="sm" icon={LockOpen} onClick={() => setLocked(false)}>
                      Unlock
                    </Button>
                    <Link to="/build-plan" className="btn btn-secondary btn-sm">
                      Build Plan <ArrowRight size={14} strokeWidth={1.75} aria-hidden />
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <Button variant="primary" icon={Lock} onClick={() => setConfirm(true)} className="h-10 px-5 text-base">
                    Lock in strategy
                  </Button>
                  <span className="text-xs text-fg-3">unlocks Build Plan</span>
                </>
              )}
            </div>
          </section>

          <div className="mt-10 grid grid-cols-1 gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
            <div className="flex min-w-0 flex-col gap-12">
              <section>
                <SectionTitle meta={`weighted coverage ${coverage.toFixed(1)} / 10`}>Rubric → features</SectionTitle>
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line text-xs text-fg-3">
                      <th className="w-44 pb-2 font-medium">criterion</th>
                      <th className="w-14 pb-2 font-medium">weight</th>
                      <th className="pb-2 font-medium">the feature that earns it</th>
                      <th className="w-40 pb-2 font-medium">coverage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {strategy.mapping.map((m) => (
                      <tr key={m.criterion} className="border-b border-line">
                        <td className="py-3 pr-4 text-sm font-medium">{m.criterion}</td>
                        <td className="py-3 pr-4 text-sm text-fg-3">{m.weight}%</td>
                        <td className="py-3 pr-6 text-sm text-fg-2">{m.feature}</td>
                        <td className="py-3">
                          <ScoreBar value={m.coverage} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <section>
                <SectionTitle meta={`${strategy.cutList.reduce((a, c) => a + c.saves, 0)}h saved`}>Cut list</SectionTitle>
                <ul className="border-t border-line">
                  {strategy.cutList.map((c) => (
                    <li key={c.item} className="grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_48px] items-baseline gap-x-4 border-b border-line py-2.5">
                      <span className="text-sm text-fg-3 line-through decoration-fg-3">{c.item}</span>
                      <span className="text-sm text-fg-2">{c.why}</span>
                      <span className="text-right text-sm font-medium">−{c.saves}h</span>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <aside className="flex min-w-0 flex-col gap-12">
              <section>
                <SectionTitle meta={usd(strategy.sponsorTargets.reduce((a, s) => a + s.amount, 0))}>Prize targets</SectionTitle>
                <ul className="border-t border-line">
                  {strategy.sponsorTargets.map((s) => (
                    <li key={s.prize} className="border-b border-line py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-medium">{s.prize}</span>
                        <span className="text-sm font-bold">{usd(s.amount)}</span>
                      </div>
                      <p className="mt-1 flex items-center gap-2 text-xs text-fg-3">
                        <StatusDot tone={s.met ? 'ok' : 'warn'} />
                        {s.requirement}
                        <span className="ml-auto">{s.fit} fit</span>
                      </p>
                    </li>
                  ))}
                </ul>
              </section>

              <section>
                <SectionTitle meta="3 similar found">Originality check</SectionTitle>
                <p className="flex items-center gap-2 text-sm font-medium">
                  <ShieldCheck size={16} strokeWidth={1.75} className="text-ok" aria-hidden />
                  <span className="text-ok">Distinct</span>
                </p>
                <p className="mt-1 text-sm text-fg-2">{strategy.originality.summary}</p>
                <ul className="mt-4 border-t border-line">
                  {strategy.originality.similar.map((s) => (
                    <li key={s.name} className="border-b border-line py-2.5">
                      <p className="text-sm">
                        {s.name} <span className="text-xs text-fg-3">· {s.where}</span>
                      </p>
                      <p className="text-xs text-fg-3">{s.diff}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-warn">{strategy.originality.risk}</p>
              </section>
            </aside>
          </div>

          <Modal
            open={confirm}
            onClose={() => setConfirm(false)}
            title="Lock in strategy?"
            description="Build Plan unlocks and the cut list becomes binding. You can unlock later, but the build plan resets."
            footer={
              <>
                <Button variant="ghost" onClick={() => setConfirm(false)}>
                  Keep editing
                </Button>
                <Button
                  variant="primary"
                  icon={Check}
                  onClick={() => {
                    setLocked(true)
                    setConfirm(false)
                  }}
                >
                  Lock in
                </Button>
              </>
            }
          >
            <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-y-2 px-5 py-4 text-sm">
              <dt className="text-fg-3">Angle</dt>
              <dd>{strategy.angle}</dd>
              <dt className="text-fg-3">Prize targets</dt>
              <dd>Relay SMS, Mapline</dd>
              <dt className="text-fg-3">Cut</dt>
              <dd className="text-fg-2">{strategy.cutList.map((c) => c.item).join(', ')}</dd>
            </dl>
          </Modal>
        </>
      )}
    </Page>
  )
}
