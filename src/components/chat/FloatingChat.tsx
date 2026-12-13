// A floating chat: a bubble in the bottom-right corner that opens a panel floating
// over the page (not a modal), so the page stays visible and usable while you talk,
// and you can watch an applied change land. Drag the panel by its header.
// Used by the Blueprint "Discuss" chat and the Deck chat.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Maximize2, Minimize2, RotateCcw, SquarePen, X } from 'lucide-react'
import { Mark } from '../shell/Logo'
import { MascotSvg } from '../shell/MascotSvg'
import { Button } from '../ui'
import { cn } from '../../lib/cn'
import { ChatWelcome, Composer, MangoMessage, MangoThinking, UserBubble } from './ChatParts'
import { clock } from '../../lib/clock'

export type FloatingChatMessage = { id: string; role: 'user' | 'assistant'; text: string; at: string }
export type FloatingChatState<M extends FloatingChatMessage> = {
  status: 'idle' | 'thinking' | 'failed'
  error: string | null
  messages: M[]
  activity: { tool: string; summary: string }[]
}

export function FloatingChat<M extends FloatingChatMessage>({
  title,
  meta,
  fabLabel = 'Discuss',
  fabAria,
  starters,
  placeholder,
  chat,
  error,
  onSend,
  onRetry,
  onCancel,
  onClear,
  renderExtra,
  beforeSend,
}: {
  title: string
  meta: ReactNode
  fabLabel?: string
  fabAria: string
  starters: string[]
  placeholder: string
  chat: FloatingChatState<M> | null
  error: string
  onSend: (text: string) => Promise<boolean>
  onRetry: () => void
  onCancel: () => void
  onClear: () => void
  /** Cards under an assistant message (proposed edits). */
  renderExtra?: (m: M) => ReactNode
  /** Runs before a message is sent (e.g. save the editor's pending changes). */
  beforeSend?: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [big, setBig] = useState(false)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  /** Offset from the bottom-right corner, moved by dragging the header. */
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const thinking = chat?.status === 'thinking'
  const messages = chat?.messages ?? []

  // Jump to the end when the chat opens and when you send; a reply arriving never scrolls.
  useEffect(() => {
    if (open || thinking) bottom.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [open, thinking])
  /** Replies newer than this were not there when the chat was opened: reveal them as they arrive. */
  const [openedAt] = useState(() => Date.now())

  const submit = async (text = draft) => {
    const t = text.trim()
    if (!t || thinking || sending) return
    setSending(true)
    try {
      await beforeSend?.()
      if (await onSend(t)) setDraft('')
    } finally {
      setSending(false)
    }
  }

  // Portalled to <body>: the app's content panel is its own containing block, so a
  // fixed child would scroll with the page instead of staying in the corner.
  if (!open)
    return createPortal(
      <button type="button" className="discuss-fab" onClick={() => setOpen(true)} aria-label={fabAria}>
        {thinking ? <MascotSvg size={22} animated="thinking" /> : <Mark size={22} />}
        <span>{thinking ? 'Mango is thinking…' : fabLabel}</span>
      </button>,
      document.body,
    )

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label={title}
      className={cn('chat-float', big && 'chat-float-big')}
      style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          setOpen(false)
        }
        // Keep the editor's shortcuts (Delete, Ctrl+Z…) out of the chat.
        e.stopPropagation()
      }}
    >
      <header
        className="flex cursor-grab touch-none items-center justify-between gap-3 border-b border-line py-2.5 pr-3 pl-4 select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { px: e.clientX, py: e.clientY, x: offset.x, y: offset.y }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !panel.current) return
          const r = panel.current.getBoundingClientRect()
          // Keep at least the header on screen.
          const x = Math.min(Math.max(d.x + e.clientX - d.px, -(window.innerWidth - r.width - 24)), 24)
          const y = Math.min(Math.max(d.y + e.clientY - d.py, -(window.innerHeight - 80)), 24)
          setOffset({ x, y })
        }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={() => setOffset({ x: 0, y: 0 })}
      >
        <h2 className="min-w-0 truncate text-sm font-bold tracking-tight">{title}</h2>
        <div className="flex shrink-0 items-center">
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" iconOnly icon={SquarePen} aria-label="New chat" disabled={thinking} onClick={onClear} />
          )}
          <Button variant="ghost" size="sm" iconOnly icon={big ? Minimize2 : Maximize2} aria-label={big ? 'Smaller' : 'Larger'} onClick={() => setBig((b) => !b)} />
          <Button variant="ghost" size="sm" iconOnly icon={X} aria-label="Close" onClick={() => setOpen(false)} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pt-4 pb-4">
        {messages.length === 0 && !thinking && (
          <ChatWelcome title={title} hint={meta} starters={starters} disabled={sending} onPick={(s) => void submit(s)} />
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <UserBubble key={m.id} text={m.text} />
          ) : (
            <MangoMessage key={m.id} text={m.text} at={clock(m.at)} stream={Date.parse(m.at) > openedAt}>
              {renderExtra?.(m)}
            </MangoMessage>
          ),
        )}

        {thinking && <MangoThinking onStop={onCancel} />}

        {chat?.status === 'failed' && chat.error && (
          <div className="flex items-start gap-2 rounded-md bg-err-dim px-3 py-2.5 text-sm" role="alert">
            <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warn" aria-hidden />
            <div className="min-w-0">
              <p className="text-fg-2">{chat.error}</p>
              {messages.at(-1)?.role === 'user' && (
                <Button size="sm" variant="ghost" icon={RotateCcw} className="mt-1 -ml-2" onClick={onRetry}>
                  Try again
                </Button>
              )}
            </div>
          </div>
        )}
        {error && (
          <p className="text-sm text-err" role="alert">
            {error}
          </p>
        )}
        <div ref={bottom} />
      </div>

      <div className="shrink-0 px-3 pb-3">
        <Composer value={draft} onChange={setDraft} onSubmit={() => void submit()} placeholder={placeholder} busy={thinking} sending={sending} />
      </div>
    </div>,
    document.body,
  )
}
