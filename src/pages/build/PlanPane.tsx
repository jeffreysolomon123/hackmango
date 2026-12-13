// Left pane of the Build screen: the plan with live task status, and the files written so far.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, LoaderCircle } from 'lucide-react'
import type { Milestone } from '../../../shared/blueprint/schemas'
import type { BuildState } from '../../../shared/build/schemas'
import { cn } from '../../lib/cn'
import type { View } from './view'

type Tab = 'plan' | 'files'

export function PlanPane({
  milestones,
  state,
  view,
  onOpen,
  className,
}: {
  milestones: Milestone[]
  state: BuildState | null
  view: View
  onOpen: (path: string) => void
  className?: string
}) {
  const [tab, setTab] = useState<Tab>('plan')
  const fileCount = view.order.length
  return (
    <aside className={cn('min-h-0 flex-col', className)} aria-label="Plan and files">
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-line px-2" role="tablist" aria-label="Left pane">
        {(
          [
            ['plan', 'Plan', null],
            ['files', 'Files', fileCount],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'flex h-6 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-xs font-medium transition-colors duration-[var(--dur-fast)]',
              tab === id ? 'bg-surface-3 text-fg' : 'text-fg-3 hover:text-fg',
            )}
          >
            {label}
            {count !== null && count > 0 && <span className="text-fg-3">{count}</span>}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{tab === 'plan' ? <PlanList milestones={milestones} state={state} /> : <FileList view={view} onOpen={onOpen} />}</div>
    </aside>
  )
}

function PlanList({ milestones, state }: { milestones: Milestone[]; state: BuildState | null }) {
  const current = useRef<HTMLLIElement>(null)
  const now = state && state.status !== 'done' ? state.currentTask : null
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [now])
  const statusOf = (id: string) => state?.tasks[id]?.status ?? 'pending'

  return (
    <ol className="py-2">
      {milestones.map((m) => {
        const done = m.tasks.filter((t) => statusOf(t.id) === 'done').length
        const active = m.tasks.some((t) => t.id === now)
        return (
          <li key={m.id} className="pb-3">
            <div className="flex items-baseline gap-2 px-3 py-1.5">
              <span className={cn('font-mono text-xs', active ? 'text-brand' : 'text-fg-3')}>{m.id}</span>
              <span className={cn('min-w-0 flex-1 truncate text-sm font-medium', done === 0 && !active && 'text-fg-2')} title={m.name}>
                {m.name}
              </span>
              <span className="shrink-0 text-xs text-fg-3">
                {done}/{m.tasks.length}
              </span>
            </div>
            <ol>
              {m.tasks.map((t) => {
                const st = statusOf(t.id)
                const isNow = t.id === now && st !== 'done'
                const stuck = st === 'failed' || st === 'blocked'
                return (
                  <li
                    key={t.id}
                    ref={isNow ? current : undefined}
                    aria-current={isNow ? 'step' : undefined}
                    className={cn('mx-1 grid grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2 rounded-sm px-2 py-1', isNow && 'bg-surface-2')}
                    title={state?.tasks[t.id]?.summary ?? t.detail}
                  >
                    <span className="grid h-5 place-items-center">
                      {st === 'done' ? (
                        <Check size={13} strokeWidth={2.5} className="text-ok" aria-label="done" />
                      ) : stuck ? (
                        <AlertTriangle size={12} strokeWidth={2} className="text-err" aria-label={st} />
                      ) : st === 'running' ? (
                        <LoaderCircle size={13} strokeWidth={2} className="animate-spin text-brand" aria-label="in progress" />
                      ) : (
                        <span className={cn('size-2.5 rounded-full border border-dashed', isNow ? 'border-warn' : 'border-fg-3')} aria-label="to do" />
                      )}
                    </span>
                    <span className={cn('min-w-0 text-sm', st === 'done' ? 'text-fg-3' : isNow ? 'text-fg' : 'text-fg-2')}>{t.title}</span>
                  </li>
                )
              })}
            </ol>
          </li>
        )
      })}
    </ol>
  )
}

function FileList({ view, onOpen }: { view: View; onOpen: (path: string) => void }) {
  const paths = [...view.order].sort((a, b) => a.localeCompare(b))
  if (!paths.length) return <p className="px-3 py-3 text-sm text-fg-3">Files appear here as the agent writes them.</p>
  return (
    <ul className="py-2">
      {paths.map((path) => {
        const f = view.files[path]
        const cut = path.lastIndexOf('/') + 1
        return (
          <li key={path}>
            <button
              type="button"
              onClick={() => onOpen(path)}
              title={path}
              className={cn(
                'mx-1 flex h-7 w-[calc(100%-8px)] cursor-pointer items-center gap-2 rounded-sm px-2 text-left font-mono text-xs transition-colors duration-[var(--dur-fast)] hover:bg-surface-2',
                view.active === path && 'bg-surface-2',
              )}
            >
              <span className="min-w-0 flex-1 truncate">
                <span className="text-fg-3">{path.slice(0, cut)}</span>
                <span className="text-fg">{path.slice(cut)}</span>
              </span>
              <span className={cn('shrink-0 font-medium', f.state === 'new' ? 'text-ok' : 'text-warn')} aria-label={f.state}>
                {f.state === 'new' ? 'A' : 'M'}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
