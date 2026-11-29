import { cn } from '../../lib/cn'
import { formatRemaining } from '../../lib/hooks'
import type { Milestone } from '../../mock/hackathon'

/**
 * Signature element A: one tick per hour of the event. Elapsed hours are
 * solid, the rest faint, milestones labelled under the axis and a single
 * accent line marks "now".
 */
export function HoursRuler({
  startsAt,
  endsAt,
  now,
  milestones,
  size = 'compact',
}: {
  startsAt: number
  endsAt: number
  now: number
  milestones: Milestone[]
  size?: 'compact' | 'large'
}) {
  const hours = Math.round((endsAt - startsAt) / 3_600_000)
  const elapsedH = Math.min(hours, Math.max(0, (now - startsAt) / 3_600_000))
  const pct = (h: number) => `${(h / hours) * 100}%`
  const large = size === 'large'
  const milestoneHours = new Set(milestones.map((m) => m.hour))
  // Hour labels every 6h, skipped where a milestone label would collide.
  const hourLabels = Array.from({ length: hours / 6 + 1 }, (_, i) => i * 6).filter(
    (h) => ![...milestoneHours].some((m) => Math.abs(m - h) < 3),
  )

  return (
    <div
      className={cn('relative w-full select-none', large ? 'h-16' : 'h-7')}
      role="img"
      aria-label={`Hour ${Math.floor(elapsedH)} of ${hours}. ${formatRemaining(endsAt - now)} left.`}
    >
      {/* axis */}
      <div className={cn('absolute inset-x-0 h-px bg-line-strong', large ? 'top-8' : 'top-3')} />
      <div
        className={cn('absolute left-0 h-0.5 bg-fg-3', large ? 'top-[31px]' : 'top-[11px]')}
        style={{ width: pct(elapsedH) }}
      />

      {/* ticks, hanging up from the axis */}
      {Array.from({ length: hours + 1 }, (_, h) => {
        const major = h % 6 === 0
        return (
          <span
            key={h}
            className={cn(
              'absolute w-px',
              h <= elapsedH ? 'bg-fg-3' : 'bg-line-strong',
              large ? (major ? 'top-5 h-3' : 'top-6 h-2') : major ? 'top-1 h-2' : 'top-2 h-1',
            )}
            style={{ left: pct(h) }}
          />
        )
      })}

      {/* hour labels */}
      {hourLabels.map((h) => (
        <span
          key={h}
          className={cn('absolute text-xs text-fg-3', large ? 'top-10' : 'top-3.5', h === 0 ? '' : '-translate-x-1/2')}
          style={{ left: pct(h) }}
        >
          {large ? `${String(h).padStart(2, '0')}h` : String(h).padStart(2, '0')}
        </span>
      ))}

      {/* milestones: diamond on the axis, label on the hour-label row.
          Labels in the last quarter end at their marker so they never run off the edge or into each other. */}
      {milestones.map((m) => {
        const alignEnd = m.hour / hours > 0.75
        return (
          <span key={m.label}>
            <span
              className={cn(
                'absolute size-[7px] -translate-x-1/2 rotate-45 border border-fg-2',
                m.hour === hours ? 'bg-fg-2' : 'bg-surface-1',
                large ? 'top-[29px]' : 'top-[9px]',
              )}
              style={{ left: pct(m.hour) }}
            />
            <span
              className={cn(
                'absolute text-xs whitespace-nowrap text-fg-2',
                large ? 'top-10' : 'top-3.5',
                alignEnd ? '-translate-x-full pr-2' : 'pl-2',
              )}
              style={{ left: pct(m.hour) }}
            >
              {m.label}
            </span>
          </span>
        )
      })}

      {/* now */}
      <span className="pointer-events-none absolute inset-y-0 w-px bg-accent" style={{ left: pct(elapsedH) }} />
      {large && (
        <span
          className="absolute top-0 -translate-x-1/2 text-xs font-bold text-accent"
          style={{ left: pct(elapsedH) }}
        >
          now
        </span>
      )}
    </div>
  )
}
