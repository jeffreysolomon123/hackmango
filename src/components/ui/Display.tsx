import type { ReactNode } from 'react'
import { Check, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useCountUp } from '../../lib/hooks'
import type { StageStatus } from '../../mock/pipeline'

/* ---------------------------------------------------------------- PageHeader */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  meta?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-line pb-6">
      <div className="min-w-0 max-w-[64ch]">
        {eyebrow && <p className="label mb-2">{eyebrow}</p>}
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-2 text-base text-fg-2">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-3">{meta}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  )
}

/* ---------------------------------------------------------------- Card */

export function Card({
  title,
  actions,
  children,
  className,
  flush,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  /** No inner padding, for lists and tables that run edge to edge. */
  flush?: boolean
}) {
  return (
    <section className={cn('card', className)}>
      {(title || actions) && (
        <header className="flex h-11 items-center justify-between gap-3 border-b border-line px-4">
          <h3 className="text-sm font-medium">{title}</h3>
          {actions}
        </header>
      )}
      <div className={flush ? undefined : 'p-4'}>{children}</div>
    </section>
  )
}

/* ---------------------------------------------------------------- StatusPill / StatusDot */

export type Tone = 'ok' | 'warn' | 'err' | 'neutral' | 'accent'

const DOT_TONE: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  err: 'bg-err',
  neutral: 'bg-fg-3',
  accent: 'bg-accent',
}

export function StatusDot({ tone = 'neutral', className }: { tone?: Tone; className?: string }) {
  return <span className={cn('dot', DOT_TONE[tone], className)} aria-hidden />
}

/** A quiet hairline chip: dot + short label. Use sparingly; plain text or a dot alone is usually enough. */
export function StatusPill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className="pill">
      <StatusDot tone={tone} />
      {children}
    </span>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>
}

/* ---------------------------------------------------------------- ScoreBar (sector bar) */

/**
 * Signature element C: a score split into 10 sectors with a tabular numeral.
 * `emphasis` uses the accent; reserve it for the page's single key score.
 */
export function ScoreBar({
  label,
  value,
  max = 10,
  emphasis,
  size = 'sm',
  hint,
  display,
}: {
  label?: string
  value: number
  max?: number
  emphasis?: boolean
  size?: 'sm' | 'lg'
  hint?: string
  /** Text instead of the numeric value, e.g. "86%". */
  display?: string
}) {
  const animated = useCountUp(value)
  const filled = (animated / max) * 10
  return (
    <div className="flex flex-col gap-1.5">
      {(label || hint) && (
        <div className="flex items-baseline justify-between gap-3">
          <span className={cn('truncate font-medium', size === 'lg' ? 'text-sm' : 'text-xs text-fg-2')}>{label}</span>
          <span className="shrink-0 text-xs text-fg-3">{hint}</span>
        </div>
      )}
      <div className="flex items-center gap-3">
        <div
          className={cn('sectors flex-1', size === 'lg' && 'sectors-lg')}
          data-emphasis={emphasis || undefined}
          role="meter"
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-label={label}
        >
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className="sector">
              <i style={{ width: `${Math.max(0, Math.min(1, filled - i)) * 100}%` }} />
            </span>
          ))}
        </div>
        <span
          className={cn(
            'w-8 shrink-0 text-right font-bold',
            size === 'lg' ? 'text-lg' : 'text-sm',
            emphasis ? 'text-accent' : 'text-fg',
          )}
        >
          {display ?? animated.toFixed(1)}
        </span>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Numeral */

/** Large tabular figure that eases into place. */
export function Numeral({
  value,
  decimals = 0,
  suffix,
  size = 'display',
  accent,
  replay,
}: {
  value: number
  decimals?: number
  suffix?: string
  size?: 'display' | 'xl' | 'lg'
  accent?: boolean
  replay?: number
}) {
  const v = useCountUp(value, 720, replay)
  return (
    <span
      className={cn(
        'tracking-tight',
        size === 'display' && 'text-display font-black',
        size === 'xl' && 'text-xl font-bold',
        size === 'lg' && 'text-lg font-bold',
        accent ? 'text-accent' : 'text-fg',
      )}
    >
      {v.toFixed(decimals)}
      {suffix && <span className="ml-0.5 text-fg-3">{suffix}</span>}
    </span>
  )
}

/* ---------------------------------------------------------------- RailNode + Stepper */

/** Node used by the pipeline rail (signature B) and the Stepper. */
export function RailNode({ status }: { status: StageStatus }) {
  if (status === 'done')
    return (
      <span className="grid size-[18px] place-items-center rounded-full bg-ok text-surface-1" aria-hidden>
        <Check size={11} strokeWidth={3.5} />
      </span>
    )
  if (status === 'current')
    return (
      <span className="grid size-[18px] place-items-center rounded-full border-[2.5px] border-accent bg-surface-1" aria-hidden>
        <span className="size-1.5 rounded-full bg-accent" />
      </span>
    )
  return <span className="size-[18px] rounded-full border-2 border-dashed border-line-strong" aria-hidden />
}

export function Stepper({ steps }: { steps: { label: string; status: StageStatus }[] }) {
  return (
    <ol className="flex items-center gap-3">
      {steps.map((s, i) => (
        <li key={s.label} className="flex min-w-0 items-center gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <RailNode status={s.status} />
            <span
              className={cn(
                'truncate text-sm',
                s.status === 'current' ? 'font-medium text-fg' : s.status === 'done' ? 'text-fg-2' : 'text-fg-3',
              )}
            >
              <span className="mr-1.5 text-fg-3">{String(i + 1).padStart(2, '0')}</span>
              {s.label}
            </span>
          </span>
          {i < steps.length - 1 && (
            <span
              className={cn('h-px w-8 shrink-0', s.status === 'done' ? 'bg-fg-3' : 'border-t border-dashed border-fg-3/60')}
              aria-hidden
            />
          )}
        </li>
      ))}
    </ol>
  )
}

/* ---------------------------------------------------------------- Page / Callout */

/** Standard page frame: same gutters and max width everywhere. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mx-auto w-full max-w-[1280px] px-8 pt-8 pb-24', className)}>{children}</div>
}

/** A hairline box with a 2px status mark on the left. Status colour stays a small signal. */
export function Callout({
  tone = 'warn',
  icon: Icon,
  title,
  children,
  action,
}: {
  tone?: Tone
  icon?: LucideIcon
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="relative flex items-start gap-3 overflow-hidden rounded-md border border-line-strong bg-surface-1 py-3 pr-4 pl-5">
      <span className={cn('absolute inset-y-0 left-0 w-0.5', DOT_TONE[tone])} aria-hidden />
      {Icon && (
        <Icon
          size={16}
          strokeWidth={1.75}
          className={cn('mt-0.5 shrink-0', tone === 'warn' ? 'text-warn' : tone === 'err' ? 'text-err' : 'text-fg-3')}
          aria-hidden
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        {children && <div className="mt-0.5 text-sm text-fg-2">{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  )
}

/** Section heading used inside pages: one size, one weight, optional meta on the right. */
export function SectionTitle({ children, meta }: { children: ReactNode; meta?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-sm font-medium">{children}</h2>
      {meta && <span className="text-xs text-fg-3">{meta}</span>}
    </div>
  )
}

/* ---------------------------------------------------------------- EmptyState / Skeleton */

/** Left-aligned, inside a dashed frame. Says what is missing and the one thing to do about it. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex items-start gap-4 rounded-md border border-dashed border-line-strong px-6 py-6">
      <Icon size={20} strokeWidth={1.5} className="mt-0.5 shrink-0 text-fg-3" aria-hidden />
      <div className="min-w-0">
        <p className="text-base font-medium">{title}</p>
        <p className="mt-1 max-w-[52ch] text-sm text-fg-2">{description}</p>
        {action && <div className="mt-4 flex gap-2">{action}</div>}
      </div>
    </div>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <span className={cn('skel block', className)} aria-hidden />
}

/** Skeleton for a page: header, one focal block and a list of rows, shaped like the real pages. */
export function PageSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3 border-b border-line pb-6">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-4 w-[28rem] max-w-full" />
      </div>
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-28 w-full" />
          <ul className="mt-4">
            {Array.from({ length: rows }, (_, i) => (
              <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)_120px] items-center gap-4 border-b border-line py-3">
                <Skeleton className="h-3 w-5" />
                <span className="flex flex-col gap-2">
                  <Skeleton className={cn('h-3', i % 2 ? 'w-2/5' : 'w-1/2')} />
                  <Skeleton className={cn('h-3', i % 3 ? 'w-4/5' : 'w-3/5')} />
                </span>
                <Skeleton className="h-1.5 w-full" />
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-14 w-32" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-1.5 w-full" />
          ))}
        </div>
      </div>
    </div>
  )
}
