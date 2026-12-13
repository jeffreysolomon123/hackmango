import { cn } from '../../lib/cn'

/** Compact segmented control: one filled segment, the rest plain (design principles, Raycast). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex h-8 items-center gap-0.5 rounded-md bg-surface-3 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-full cursor-pointer rounded-sm px-3 text-xs font-semibold transition-colors duration-[var(--dur-fast)]',
            o.value === value ? 'bg-surface-1 text-fg shadow-hi' : 'text-fg-3 hover:text-fg-2',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
