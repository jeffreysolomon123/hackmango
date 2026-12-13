// Small controls for the deck editor: a colour picker that knows the theme palette,
// a number stepper, and an icon toggle.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Minus, Plus, type LucideIcon } from 'lucide-react'
import type { Color, DeckTheme } from '../../../shared/deck/schemas'
import { COLOR_TOKEN_LABEL, COLOR_TOKENS, SWATCHES } from '../../../shared/deck/themes'
import { Tooltip } from '../../components/ui'
import { cn } from '../../lib/cn'
import { resolveColor } from './slide-style'

const CHECKER = 'repeating-conic-gradient(#888 0% 25%, #ccc 0% 50%) 50% / 8px 8px'

function Swatch({ color, active, label, onClick }: { color: string; active: boolean; label: string; onClick: () => void }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={active}
        className={cn('size-6 cursor-pointer rounded-full border border-line-strong transition-transform duration-[var(--dur-fast)] hover:scale-110', active && 'ring-2 ring-[rgb(232_141_204)] ring-offset-2 ring-offset-surface-1')}
        style={{ background: color === 'transparent' ? CHECKER : color }}
      />
    </Tooltip>
  )
}

/** Closes on a click outside or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return { open, setOpen, ref }
}

export function ColorPicker({
  value,
  onChange,
  theme,
  label,
  allowTransparent,
  compact,
}: {
  value: Color
  onChange: (c: Color) => void
  theme: DeckTheme
  label: string
  allowTransparent?: boolean
  compact?: boolean
}) {
  const p = usePopover()
  const shown = resolveColor(value, theme)
  const hex = shown === 'transparent' ? '#ffffff' : shown
  return (
    <div ref={p.ref} className="relative">
      <button
        type="button"
        onClick={() => p.setOpen((o) => !o)}
        aria-label={`${label}: ${value}`}
        aria-expanded={p.open}
        className={cn('flex cursor-pointer items-center gap-2 rounded-sm border border-line bg-surface-2 text-xs text-fg-2 hover:border-line-strong', compact ? 'h-7 px-1.5' : 'h-8 w-full px-2')}
      >
        <span className="size-4 shrink-0 rounded-full border border-line-strong" style={{ background: shown === 'transparent' ? CHECKER : shown }} />
        {!compact && <span className="truncate">{value in COLOR_TOKEN_LABEL ? COLOR_TOKEN_LABEL[value as keyof typeof COLOR_TOKEN_LABEL] : value === 'transparent' ? 'None' : value}</span>}
      </button>
      {p.open && (
        <div className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-md border border-line-strong bg-surface-1 p-3 shadow-pop">
          <p className="text-xs text-fg-3">theme colours</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {COLOR_TOKENS.map((t) => (
              <Swatch key={t} color={theme.colors[t]} label={COLOR_TOKEN_LABEL[t]} active={value === t} onClick={() => onChange(t)} />
            ))}
            {allowTransparent && <Swatch color="transparent" label="None" active={value === 'transparent'} onClick={() => onChange('transparent')} />}
          </div>
          <p className="mt-3 text-xs text-fg-3">colours</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SWATCHES.map((c) => (
              <Swatch key={c} color={c} label={c} active={value === c} onClick={() => onChange(c)} />
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-fg-2">
            <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} className="h-7 w-10 cursor-pointer rounded-sm border border-line bg-transparent" />
            Custom
            <span className="ml-auto font-mono text-fg-3">{hex}</span>
          </label>
        </div>
      )}
    </div>
  )
}

export function Stepper({ value, onChange, step = 1, min, max, label, suffix }: { value: number; onChange: (n: number) => void; step?: number; min: number; max: number; label: string; suffix?: string }) {
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.round(n * 100) / 100))
  return (
    <div className="flex h-7 items-center rounded-sm border border-line bg-surface-2" role="group" aria-label={label}>
      <button type="button" className="grid h-full w-6 cursor-pointer place-items-center text-fg-3 hover:text-fg" aria-label={`Smaller ${label}`} onClick={() => onChange(clamp(value - step))}>
        <Minus size={12} strokeWidth={2} />
      </button>
      <input
        type="number"
        value={Math.round(value * 10) / 10}
        step={step}
        min={min}
        max={max}
        aria-label={label}
        onChange={(e) => e.target.value !== '' && onChange(clamp(Number(e.target.value)))}
        className="h-full w-11 bg-transparent text-center text-xs tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && <span className="pr-1 text-xs text-fg-3">{suffix}</span>}
      <button type="button" className="grid h-full w-6 cursor-pointer place-items-center text-fg-3 hover:text-fg" aria-label={`Larger ${label}`} onClick={() => onChange(clamp(value + step))}>
        <Plus size={12} strokeWidth={2} />
      </button>
    </div>
  )
}

export function IconToggle({ icon: Icon, label, active, onClick, disabled }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'grid size-7 cursor-pointer place-items-center rounded-sm text-fg-2 transition-colors duration-[var(--dur-fast)] hover:bg-surface-3 hover:text-fg disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent',
          active && 'bg-surface-3 text-fg',
        )}
      >
        <Icon size={15} strokeWidth={1.75} />
      </button>
    </Tooltip>
  )
}

/** A dropdown of buttons (used for "Text", "Shape", "Picture" and "Add slide"). */
export function Menu({ trigger, children, align = 'left', up }: { trigger: (toggle: () => void, open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; up?: boolean }) {
  const p = usePopover()
  return (
    <div ref={p.ref} className="relative">
      {trigger(() => p.setOpen((o) => !o), p.open)}
      {p.open && (
        <div
          className={cn('absolute z-30 min-w-44 rounded-md border border-line-strong bg-surface-1 p-1 shadow-pop', up ? 'bottom-full mb-1.5' : 'top-full mt-1.5', align === 'right' ? 'right-0' : 'left-0')}
          role="menu"
        >
          {children(() => p.setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function MenuItem({ icon: Icon, label, hint, onClick }: { icon?: LucideIcon; label: string; hint?: string; onClick: () => void }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex w-full cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-sm text-fg-2 hover:bg-surface-3 hover:text-fg">
      {Icon && <Icon size={14} strokeWidth={1.75} className="shrink-0 text-fg-3" />}
      <span className="flex-1">{label}</span>
      {hint && <span className="text-xs text-fg-3">{hint}</span>}
    </button>
  )
}
