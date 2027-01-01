import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  icon?: LucideIcon
  invalid?: boolean
  inputSize?: 'sm' | 'md'
  mono?: boolean
  force?: 'hover' | 'focus'
}

export function Input({ icon: Icon, invalid, inputSize = 'md', mono, force, className, ...rest }: InputProps) {
  return (
    <div className="relative w-full">
      {Icon && (
        <Icon
          size={14}
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
      )}
      <input
        className={cn('input', inputSize === 'sm' && 'input-sm', Icon && 'pl-8', mono && 'font-mono', className)}
        aria-invalid={invalid || undefined}
        data-force={force}
        {...rest}
      />
    </div>
  )
}

/** ISO date-time → the local "YYYY-MM-DDTHH:mm" a datetime-local input takes; '' when it is not a date. */
function toLocalInput(iso: string | null) {
  const d = new Date(iso ?? NaN)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number, len = 2) => String(n).padStart(len, '0')
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** A date and time picker in the viewer's time zone. Reads and gives back ISO strings; null when cleared. */
export function DateTimeInput({
  value,
  onChange,
  ...rest
}: Omit<InputProps, 'value' | 'onChange' | 'type' | 'icon'> & { value: string | null; onChange: (iso: string | null) => void }) {
  // Kept as typed: turning a half-typed year into a date and back would fight the keyboard.
  const [text, setText] = useState(() => toLocalInput(value))
  const unreadable = value && !text && Number.isNaN(Date.parse(value))
  return (
    <div>
      <Input
        {...rest}
        type="datetime-local"
        max="9999-12-31T23:59"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const d = new Date(e.target.value)
          onChange(Number.isNaN(d.getTime()) ? null : d.toISOString())
        }}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker()
          } catch {
            /* not supported here: the field can still be typed in */
          }
        }}
      />
      <p className="mt-1 text-xs text-fg-3">
        {unreadable ? `The page says "${value}". Pick the date and time.` : `Your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone})`}
      </p>
    </div>
  )
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options: { value: string; label: string }[]
  selectSize?: 'sm' | 'md'
  icon?: LucideIcon
}

export function Select({ options, selectSize = 'md', icon: Icon, className, ...rest }: SelectProps) {
  return (
    <div className={cn('relative', className)}>
      {Icon && (
        <Icon
          size={14}
          strokeWidth={1.75}
          className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-3"
          aria-hidden
        />
      )}
      <select
        className={cn('input select', selectSize === 'sm' && 'input-sm', Icon && 'pl-8')}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        strokeWidth={1.75}
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fg-3"
        aria-hidden
      />
    </div>
  )
}

export function Textarea({
  className,
  invalid,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={cn('input textarea', className)} aria-invalid={invalid || undefined} {...rest} />
}

/** Checkbox with a label. The box fills with the accent when checked. */
export function Checkbox({
  checked,
  onChange,
  children,
  className,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', className)}>
      <span className="check mt-0.5">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {checked && <Check size={12} strokeWidth={3} aria-hidden />}
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  )
}

/** Label + control + hint/error, stacked on the 4px grid. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string
  hint?: string
  error?: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-fg-2">
        {label}
      </label>
      {children(id)}
      {error ? (
        <p className="text-xs text-err">{error}</p>
      ) : (
        hint && <p className="text-xs text-fg-3">{hint}</p>
      )}
    </div>
  )
}
