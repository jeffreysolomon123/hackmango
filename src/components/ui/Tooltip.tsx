import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'

type Placement = 'top' | 'bottom' | 'right'

type TooltipProps = {
  content: ReactNode
  children: ReactNode
  placement?: Placement
  /** When false the tooltip never shows (e.g. text that isn't truncated). */
  enabled?: boolean
  className?: string
  /** Force it open, for the styleguide. */
  forceOpen?: boolean
}

const GAP = 8

/**
 * Hover/focus tooltip, rendered in a portal with fixed positioning so it is
 * never clipped by scrolling containers like the sidebar.
 */
export function Tooltip({ content, children, placement = 'top', enabled = true, className, forceOpen }: TooltipProps) {
  const anchor = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ left: -9999, top: -9999 })
  const visible = (open || forceOpen) && enabled

  useLayoutEffect(() => {
    if (!visible || !anchor.current || !tip.current) return
    const a = anchor.current.getBoundingClientRect()
    const t = tip.current.getBoundingClientRect()
    let left = a.left + a.width / 2 - t.width / 2
    let top = placement === 'top' ? a.top - t.height - GAP : a.bottom + GAP
    if (placement === 'right') {
      left = a.right + GAP
      top = a.top + a.height / 2 - t.height / 2
    }
    left = Math.max(8, Math.min(left, window.innerWidth - t.width - 8))
    setPos({ left, top })
  }, [visible, placement, content])

  const show = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(true), 300)
  }
  const hide = () => {
    window.clearTimeout(timer.current)
    setOpen(false)
  }

  return (
    <span
      ref={anchor}
      className={cn('inline-flex min-w-0', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {visible &&
        createPortal(
          <div ref={tip} role="tooltip" className="tooltip" style={pos}>
            {content}
          </div>,
          document.body,
        )}
    </span>
  )
}

/** Single-line text that truncates with an ellipsis and shows the full text in a tooltip only when cut off. */
export function Truncate({ text, className, mono }: { text: string; className?: string; mono?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [cut, setCut] = useState(false)
  return (
    <Tooltip content={text} enabled={cut} className="max-w-full">
      <span
        ref={ref}
        tabIndex={cut ? 0 : undefined}
        onMouseEnter={() => ref.current && setCut(ref.current.scrollWidth > ref.current.clientWidth)}
        onFocus={() => ref.current && setCut(ref.current.scrollWidth > ref.current.clientWidth)}
        className={cn('block truncate', mono && 'font-mono', className)}
      >
        {text}
      </span>
    </Tooltip>
  )
}
