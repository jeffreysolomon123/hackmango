// The chat look from Home, shared by every chat in the app (Idea, Plan, Deck):
// your messages as soft bubbles, Mango's answers beside the mascot, the animated
// "Mango is thinking" row and the rounded composer. Presentation only.

import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import { Mark } from '../shell/Logo'
import { MascotSvg } from '../shell/MascotSvg'
import { Button, RichText } from '../ui'
import { cn } from '../../lib/cn'
import { useReveal } from '../../lib/use-reveal'

export function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-[20px] rounded-br-md bg-surface-3 px-4 py-2.5 text-sm leading-6 whitespace-pre-wrap">{text}</div>
    </div>
  )
}

/**
 * Mango's answer: the mascot, "Mango · 14:05", the text, then anything extra (cards).
 * With `stream`, the text is revealed word by word and the extras follow once it is in.
 */
export function MangoMessage({ text, at, stream = false, children }: { text: string; at?: string; stream?: boolean; children?: ReactNode }) {
  const shown = useReveal(text, stream)
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface-1">
        <Mark size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-fg-3">
          Mango{at && <span className="font-normal"> · {at}</span>}
        </p>
        <div className="mt-1 text-sm leading-6 text-fg">
          <RichText text={shown.text} />
          {!shown.done && <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-full bg-accent align-middle" aria-hidden />}
        </div>
        {shown.done && children}
      </div>
    </div>
  )
}

/** The animated mascot and "Mango is thinking…", with an optional Stop. */
export function MangoThinking({ onStop }: { onStop?: () => void }) {
  return (
    <div className="flex items-center gap-3" role="status" aria-label="Mango is writing a reply">
      <span className="mango-thinking size-10">
        <MascotSvg size={30} animated="thinking" />
      </span>
      <span className="flex items-baseline text-sm text-fg-3">
        Mango is thinking
        <span className="thinking-dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
      </span>
      {onStop && (
        <Button size="sm" variant="ghost" icon={Square} onClick={onStop} className="ml-auto">
          Stop
        </Button>
      )}
    </div>
  )
}

/** Empty state: the floating mascot, a line of help and starter prompts as cards. */
export function ChatWelcome({
  title,
  hint,
  starters,
  disabled,
  onPick,
}: {
  title: string
  hint: ReactNode
  starters: string[]
  disabled?: boolean
  onPick: (s: string) => void
}) {
  return (
    <div className="flex flex-col items-center pt-6 text-center">
      <MascotSvg size={48} animated />
      <h3 className="mt-4 text-base font-bold tracking-tight text-balance">{title}</h3>
      <div className="mt-1.5 max-w-[42ch] text-sm text-fg-2">{hint}</div>
      <div className="mt-6 flex w-full flex-col gap-2">
        {starters.map((s) => (
          <button
            key={s}
            type="button"
            disabled={disabled}
            onClick={() => onPick(s)}
            className="card card-hover cursor-pointer px-4 py-3 text-left text-sm font-medium text-fg-2 hover:text-fg disabled:cursor-default"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  )
}

/** The rounded composer from Home. Enter sends, Shift+Enter adds a line. */
export function Composer({
  value,
  onChange,
  onSubmit,
  placeholder,
  busy,
  sending,
  focus = true,
  extra,
}: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  placeholder: string
  /** Mango is answering: you can type, but not send. */
  busy?: boolean
  sending?: boolean
  /** Focus the box (caret at the end) whenever this turns true, e.g. when the panel opens. */
  focus?: boolean
  /** Quiet controls on the left of the bottom row (e.g. New chat). */
  extra?: ReactNode
}) {
  const box = useRef<HTMLTextAreaElement>(null)

  // Grow with the content, up to ~8 lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [value])

  useEffect(() => {
    if (!focus) return
    const t = window.setTimeout(() => {
      const el = box.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 50)
    return () => window.clearTimeout(t)
  }, [focus])

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <div className="rounded-[22px] border border-line-strong bg-surface-1 shadow-card transition-[border-color] duration-[var(--dur-fast)] focus-within:border-fg-3">
        <textarea
          ref={box}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              onSubmit()
            }
          }}
          placeholder={busy ? 'Mango is answering…' : placeholder}
          aria-label="Message"
          className="no-ring block w-full resize-none bg-transparent px-4 pt-3.5 pb-1.5 text-sm leading-6 placeholder:text-fg-3"
        />
        <div className="flex items-center gap-1 px-2 pb-2">
          {extra}
          <button
            type="submit"
            aria-label="Send"
            disabled={!value.trim() || busy || sending}
            className={cn(
              'ml-auto grid size-8 cursor-pointer place-items-center rounded-full bg-accent text-accent-fg transition-[background-color,transform,opacity] duration-[var(--dur-fast)] hover:-translate-y-px hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-fg-3',
              sending && 'animate-pulse',
            )}
          >
            <ArrowUp size={16} strokeWidth={2.5} aria-hidden />
          </button>
        </div>
      </div>
    </form>
  )
}
