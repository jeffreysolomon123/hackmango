import { useRef, type KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'

type Tab = { id: string; label: string; count?: number }

/** Underline tabs with arrow-key navigation. The active tab carries the accent. */
export function Tabs({
  tabs,
  value,
  onChange,
  className,
  label,
}: {
  tabs: Tab[]
  value: string
  onChange: (id: string) => void
  className?: string
  label: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  function onKeyDown(e: KeyboardEvent, index: number) {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const next = (index + dir + tabs.length) % tabs.length
    onChange(tabs[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className={cn('flex gap-6 border-b border-line', className)}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el
          }}
          role="tab"
          type="button"
          className="tab"
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-fg-3">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
