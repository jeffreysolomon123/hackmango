// Centre pane of the Build screen: the agent's live feed (what it says, the tools it
// runs, the checks it passes) and the box for asking about it or steering it.

import { memo, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Check, FilePlus, FileText, Flag, Globe, LoaderCircle, Minus, Pencil, Search, Terminal, Wrench, X, type LucideIcon } from 'lucide-react'
import type { BuildStatus } from '../../../shared/build/schemas'
import { RichText } from '../../components/ui'
import { cn } from '../../lib/cn'
import { activityOf, isChatting, plainActivity, type FeedItem, type View } from './view'

const TOOL_ICON: Record<string, LucideIcon> = { Read: FileText, Write: FilePlus, Edit: Pencil, Bash: Terminal, Grep: Search, Glob: Search, WebSearch: Globe, WebFetch: Globe }
const fmtH = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)}h`

export function Feed({
  view,
  status,
  idle,
  progress,
  onOpen,
  onAsk,
  answering,
  className,
}: {
  view: View
  /** null: the build has not been started. */
  status: BuildStatus | null
  /** Shown instead of the feed before the build starts. */
  idle: ReactNode
  /** Shown instead of the log once started: the plain-words view. */
  progress?: ReactNode
  onOpen: (path: string) => void
  onAsk: (text: string) => Promise<void>
  /** Messages being answered right now. */
  answering: string[]
  className?: string
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [away, setAway] = useState(false)
  /** The plan summary alone reads from the top; a log or a conversation follows its end. */
  const follows = !progress || isChatting(view)

  // Follow the newest line unless the reader has scrolled up to look at something.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current && follows) el.scrollTop = el.scrollHeight
  })
  const onScroll = () => {
    const el = scroller.current
    if (!el || !follows) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
    setAway(!stick.current)
  }
  const jump = () => {
    stick.current = true
    setAway(false)
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }


  // Your own message always comes into view.
  const send = (text: string) => {
    jump()
    return onAsk(text)
  }

  return (
    <section className={cn('relative flex min-h-0 flex-col', className)} aria-label="Mango">
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {status === null ? (
          idle
        ) : progress ? (
          progress
        ) : (
          <ol className="mx-auto flex max-w-[720px] flex-col gap-2" aria-live="polite">
            {view.feed.map((item) => (
              <Row key={item.id} item={item} live={status === 'running'} pending={item.kind === 'user' && !!item.ask && answering.includes(item.ask)} onOpen={onOpen} />
            ))}
          </ol>
        )}
      </div>

      {away && follows && (
        <button
          type="button"
          onClick={jump}
          className="absolute bottom-28 left-1/2 flex h-7 -translate-x-1/2 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong bg-surface-3 px-3 text-xs font-medium text-fg shadow-pop"
        >
          <ArrowDown size={12} strokeWidth={2} aria-hidden /> Latest
        </button>
      )}

      <div className="shrink-0 border-t border-line px-5 pt-2 pb-4">
        <div className="mx-auto max-w-[720px]">
          <p className="flex h-6 items-center gap-2 text-xs text-fg-3" role="status">
            {status === 'running' ? (
              <>
                <LoaderCircle size={12} strokeWidth={2} className="animate-spin text-brand" aria-hidden />
                <span className={cn('min-w-0 truncate', !progress && 'font-mono')}>{progress ? `Mango is ${plainActivity(view).toLowerCase()}` : activityOf(view)}</span>
              </>
            ) : status === 'paused' ? (
              'Paused. Resume to carry on from this task.'
            ) : status === 'review' ? (
              'Waiting for your review.'
            ) : status === 'failed' ? (
              'Stopped on a problem. Say what to do differently if it helps, then resume.'
            ) : status === 'done' ? (
              'Build finished. You can still have anything changed or fixed.'
            ) : (
              'Not started.'
            )}
          </p>
          <Composer status={status} onSend={send} />
        </div>
      </div>
    </section>
  )
}

function Composer({ status, onSend }: { status: BuildStatus | null; onSend: (text: string) => Promise<void> }) {
  const disabled = status === null
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [text])

  const send = async (e?: FormEvent) => {
    e?.preventDefault()
    const t = text.trim()
    if (!t || disabled || busy) return
    setBusy(true)
    setErr(null)
    try {
      await onSend(t)
      setText('')
    } catch (x) {
      setErr((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <form
      onSubmit={send}
      className={cn(
        'flex items-end gap-2 rounded-md border border-line-strong bg-surface-2 p-1.5 shadow-hi',
        disabled && 'opacity-60',
      )}
    >
      <textarea
        ref={box}
        rows={1}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) void send(e)
        }}
        placeholder={disabled ? 'Start the build to send a message' : status === 'done' ? 'Say what to change or fix, or ask anything' : status === 'review' ? 'Say what to change or fix, or ask anything' : 'Say what to change or fix, or ask anything. The build keeps going.'}
        aria-label="Message Mango"
        className="no-ring min-h-7 flex-1 resize-none bg-transparent px-2 py-1 text-sm text-fg placeholder:text-fg-3"
      />
      <button type="submit" disabled={disabled || busy || !text.trim()} aria-label="Send" className="btn btn-primary btn-sm btn-icon shrink-0">
        <ArrowUp size={14} strokeWidth={2.25} aria-hidden />
      </button>
    </form>
    {err && <p className="mt-1.5 text-xs text-err">{err}</p>}
    </>
  )
}

export const Row = memo(function Row({ item, live, pending, onOpen }: { item: FeedItem; live: boolean; /** A message being answered. */ pending: boolean; onOpen: (path: string) => void }) {
  switch (item.kind) {
    case 'milestone':
      return (
        <li className="build-in mt-6 first:mt-0">
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-brand-dim px-2 py-0.5 font-mono text-xs font-medium text-brand">{item.code}</span>
            <h3 className="text-base font-bold tracking-tight">{item.name}</h3>
            <span className="h-px min-w-4 flex-1 bg-line" aria-hidden />
          </div>
          <p className="mt-1 text-sm text-fg-3">{item.goal}</p>
        </li>
      )
    case 'task':
      return (
        <li className="build-in mt-4 flex items-baseline gap-2 text-sm">
          <span className="font-mono text-xs text-fg-3">{item.code}</span>
          <span className="min-w-0 font-medium">{item.title}</span>
          <span className="ml-auto shrink-0 text-xs text-fg-3">{fmtH(item.hours)}</span>
        </li>
      )
    case 'change':
      return (
        <li className="build-in mt-6 text-sm">
          <span className="font-semibold text-brand">Your change</span> <span className="font-medium">{item.text}</span>
        </li>
      )
    case 'say':
      return (
        <li className="max-w-[68ch] py-0.5 text-sm whitespace-pre-wrap text-fg">
          {item.text.slice(0, item.shown)}
          {item.shown < item.text.length && <span className="build-caret" aria-hidden />}
        </li>
      )
    case 'user':
      return (
        <li className="build-in my-1 flex flex-col gap-2">
          <p className="ml-auto max-w-[80%] rounded-md bg-surface-3 px-3 py-2 text-sm break-words whitespace-pre-wrap">{item.text}</p>
          {pending && (
            <p className="flex items-center gap-2 text-sm text-fg-3">
              <LoaderCircle size={13} strokeWidth={2} className="animate-spin text-brand" aria-hidden /> Looking into it…
            </p>
          )}
        </li>
      )
    case 'reply':
      return (
        <li className="build-in my-1 min-w-0 text-sm">
          <RichText text={item.text} />
          {item.change && (
            <p className="mt-1.5 flex items-start gap-1.5 text-xs text-fg-2">
              <Check size={13} strokeWidth={2.5} className="mt-0.5 shrink-0 text-ok" aria-hidden />
              <span>Mango will do this: {item.change}</span>
            </p>
          )}
        </li>
      )
    case 'tool': {
      const Icon = TOOL_ICON[item.tool] ?? Wrench
      const inner = (
        <>
          <Icon size={13} strokeWidth={1.75} className="shrink-0 text-fg-3" aria-hidden />
          <span className="shrink-0 text-xs font-medium text-fg-2">{item.tool}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-fg">{item.target}</span>
          <span className={cn('shrink-0 font-mono text-xs', item.file ? 'text-ok' : 'text-fg-3')}>{item.meta}</span>
          {item.running ? (
            <LoaderCircle size={13} strokeWidth={2} className={cn('shrink-0 text-brand', live && 'animate-spin')} aria-label="running" />
          ) : item.error ? (
            <X size={13} strokeWidth={2.5} className="shrink-0 text-err" aria-label="failed" />
          ) : (
            <Check size={13} strokeWidth={2.5} className="shrink-0 text-fg-3" aria-label="done" />
          )}
        </>
      )
      const box = 'flex h-7 w-full items-center gap-2 rounded-sm border border-line bg-surface-2/60 px-2 text-left'
      return (
        <li className="build-in">
          {item.file ? (
            <button type="button" onClick={() => onOpen(item.file!)} title="Open in the editor" className={cn(box, 'cursor-pointer transition-colors duration-[var(--dur-fast)] hover:border-line-strong hover:bg-surface-2')}>
              {inner}
            </button>
          ) : (
            <div className={box}>{inner}</div>
          )}
          {item.output.length > 0 && (
            <pre className={cn('mt-1 overflow-hidden rounded-sm bg-bg px-2.5 py-1.5 font-mono text-xs leading-5', item.error ? 'text-err' : 'text-fg-3')}>{item.output.slice(-6).join('\n')}</pre>
          )}
        </li>
      )
    }
    case 'result':
      return (
        <li className="build-in mt-1 text-sm">
          <span className={cn('font-medium', item.status === 'done' ? 'text-ok' : 'text-err')}>
            {item.code} {item.status === 'done' ? 'done' : item.status}.
          </span>{' '}
          <span className="text-fg-2">{item.summary}</span>
        </li>
      )
    case 'check': {
      const { pass, text, note } = item.check
      return (
        <li className="build-in grid grid-cols-[16px_minmax(0,1fr)] items-start gap-x-2 pl-0.5 text-sm text-fg-2" title={note || undefined}>
          <span className="grid h-5 place-items-center">
            {pass === true ? (
              <Check size={13} strokeWidth={2.5} className="text-ok" aria-label="passed" />
            ) : pass === false ? (
              <X size={13} strokeWidth={2.5} className="text-err" aria-label="failed" />
            ) : (
              <Minus size={13} strokeWidth={2.5} className="text-fg-3" aria-label="not reported" />
            )}
          </span>
          <span className="min-w-0">
            {text}
            {pass !== true && note && <span className="block text-xs text-fg-3">{note}</span>}
          </span>
        </li>
      )
    }
    case 'notice':
      return (
        <li className="build-in mt-2 grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 rounded-md border border-line-strong bg-surface-2/60 px-3 py-2.5 text-sm">
          <AlertTriangle size={14} strokeWidth={1.75} className={cn('mt-0.5', item.tone === 'err' ? 'text-err' : 'text-warn')} aria-hidden />
          <span className="min-w-0 text-fg-2">{item.text}</span>
        </li>
      )
    case 'shipped':
      return (
        <li className="build-in mt-3 grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 rounded-md border border-brand/25 bg-brand-dim px-3 py-2.5">
          <Flag size={14} strokeWidth={1.75} className="mt-0.5 text-brand" aria-hidden />
          <span className="min-w-0">
            <span className="block text-sm font-medium">
              {item.code} done: {item.name}
            </span>
            <span className="mt-0.5 block text-sm text-fg-2">You can demo this now: {item.demoable}</span>
          </span>
        </li>
      )
  }
})
