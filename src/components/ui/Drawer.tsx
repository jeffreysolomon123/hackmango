import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'

/** A side sheet on the right, built on the native <dialog> (focus trap, Esc, inert page). */
export function Drawer({
  open,
  onClose,
  title,
  meta,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  meta?: ReactNode
  /** Extra classes on the sheet, e.g. a scoped theme. */
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={className ? `drawer ${className}` : 'drawer'}
      aria-labelledby="drawer-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      {open && (
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 pt-4 pb-3">
            <div className="min-w-0">
              <h2 id="drawer-title" className="text-lg font-bold tracking-tight">
                {title}
              </h2>
              {meta && <div className="mt-0.5 text-xs text-fg-3">{meta}</div>}
            </div>
            <Button variant="ghost" size="sm" iconOnly icon={X} aria-label="Close" onClick={onClose} className="-mr-2" />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      )}
    </dialog>
  )
}
