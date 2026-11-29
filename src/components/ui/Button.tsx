import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { LoaderCircle, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: 'sm' | 'md'
  icon?: LucideIcon
  iconRight?: LucideIcon
  /** Icon-only button; pass an aria-label. */
  iconOnly?: boolean
  loading?: boolean
  /** Keyboard hint shown at the end, e.g. "Ctrl O". */
  kbd?: string
  /** Styleguide only: render a state without interacting. */
  force?: 'hover' | 'focus' | 'active'
  children?: ReactNode
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  iconOnly,
  loading,
  kbd,
  force,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const iconSize = size === 'sm' ? 14 : 16
  return (
    <button
      type={type}
      className={cn('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', iconOnly && 'btn-icon', className)}
      data-force={force}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <LoaderCircle size={iconSize} strokeWidth={1.75} className="animate-spin" aria-hidden />
      ) : (
        Icon && <Icon size={iconSize} strokeWidth={1.75} aria-hidden />
      )}
      {!iconOnly && children}
      {IconRight && !loading && <IconRight size={iconSize} strokeWidth={1.75} aria-hidden />}
      {kbd && <kbd className="kbd -mr-1 ml-1">{kbd}</kbd>}
    </button>
  )
}
