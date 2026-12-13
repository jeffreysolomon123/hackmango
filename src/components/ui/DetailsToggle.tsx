// "Details": secondary information, closed by default. The open/closed choice is
// remembered per viewer when `storageKey` is given (best effort).

import { useId, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useRemembered } from '../../lib/remembered'

export function DetailsToggle({
  storageKey,
  label = 'Details',
  hideLabel = 'Hide details',
  className,
  children,
}: {
  storageKey?: string
  label?: string
  hideLabel?: string
  className?: string
  children: ReactNode
}) {
  const [open, setOpen] = useRemembered(storageKey)
  const id = useId()
  return (
    <section className={className}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id} className="btn btn-ghost -ml-3">
        <ChevronDown size={18} strokeWidth={2.25} className={cn('transition-transform duration-[var(--dur-base)]', open && 'rotate-180')} aria-hidden />
        {open ? hideLabel : label}
      </button>
      {open && (
        <div id={id} className="mt-3">
          {children}
        </div>
      )}
    </section>
  )
}
