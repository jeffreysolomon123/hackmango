import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowDown, ArrowUp, Check, ChevronDown, Copy, History, SquarePen, X } from 'lucide-react'
import { Mark } from '../components/shell/Logo'
import { MascotSvg } from '../components/shell/MascotSvg'
import { AGENT_NAMES, agentForModel, useShell } from '../components/shell/shell-context'
import { Button, RichText } from '../components/ui'
import { ACCESS_LEVELS, connectAgent, sendChat, type Access } from '../lib/agent'
import { deleteChat, loadChats, saveChat, titleFor, whenLabel, type SavedChat } from '../lib/chat-history'
import { cn } from '../lib/cn'
import { splitHackathon } from '../lib/hackathon-from-chat'
import { useReveal } from '../lib/use-reveal'
import { models } from '../mock/workspace'
import type { ChatMessage } from './chat-types'
import { HackathonCard } from './home/HackathonCard'

const time = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
/** Unique across page loads, since chats are saved. */
const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

const SUGGESTIONS = ['Summarise this codebase in five bullets', 'What should I build next?', 'Find the riskiest part of the code']
const FIRST_STEPS = ['Help me fill in my hackathon details', 'How do I use HackMango?', 'Summarise this codebase in five bullets']

/* ------------------------------------------------------------------ message rendering */

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).catch(() => {})
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      }}
      className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-fg-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-3 hover:text-fg"
    >
      {copied ? <Check size={13} strokeWidth={2.5} aria-hidden /> : <Copy size={13} strokeWidth={2} aria-hidden />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** Mango's reply: revealed word by word when it has just arrived, then a quiet action row. */
function AgentReply({ m, stream, onHackathonSaved }: { m: ChatMessage; stream: boolean; onHackathonSaved: () => void }) {
  const { text: body, draft } = splitHackathon(m.text)
  const shown = useReveal(body, stream)
  return (
    <div className="group flex gap-3">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-line bg-surface-1">
        <Mark size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-fg-3">
          Mango <span className="font-normal">· {m.at}</span>
        </p>
        <div className="mt-1.5 max-w-[70ch] text-[15px] leading-7 text-fg">
          <RichText text={shown.text} />
          {!shown.done && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-full bg-accent align-middle" aria-hidden />}
        </div>
        {shown.done && draft && <HackathonCard draft={draft} saved={!!m.hackathonSaved} onSaved={onHackathonSaved} />}
        {shown.done && (
          <div className="mt-2 -ml-2.5 flex items-center opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100 focus-within:opacity-100">
            <CopyButton text={body} />
          </div>
        )}
      </div>
    </div>
  )
}

function Message({ m, stream, onHackathonSaved }: { m: ChatMessage; stream: boolean; onHackathonSaved: () => void }) {
  if (m.role === 'user')
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-[20px] rounded-br-md bg-surface-3 px-4 py-2.5 text-[15px] leading-6 whitespace-pre-wrap">{m.text}</div>
      </div>
    )
  if (m.role === 'tool') return null // internal agent detail; not shown
  if (m.role === 'error' || m.role === 'notice')
    return (
      <div className={cn('flex items-start gap-2.5 rounded-md px-4 py-3 text-sm', m.role === 'error' ? 'bg-err-dim' : 'bg-surface-3')}>
        <AlertTriangle size={16} strokeWidth={2} className={cn('mt-0.5 shrink-0', m.role === 'error' ? 'text-err' : 'text-warn')} aria-hidden />
        <p className={cn('whitespace-pre-wrap', m.role === 'error' ? 'text-err' : 'text-fg-2')}>{m.text}</p>
      </div>
    )
  return <AgentReply m={m} stream={stream} onHackathonSaved={onHackathonSaved} />
}

/** Earlier chats in this project: open one to carry on, or delete it. */
function HistoryMenu({
  chats,
  currentId,
  disabled,
  onOpen,
  onDelete,
}: {
  chats: SavedChat[]
  currentId: string
  disabled: boolean
  onOpen: (c: SavedChat) => void
  onDelete: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <Button size="sm" variant="ghost" icon={History} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        Chats
      </Button>
      {open && (
        <div className="absolute top-full right-0 z-20 mt-2 w-80 overflow-hidden rounded-lg border border-line bg-surface-1 shadow-pop">
          <p className="border-b border-line px-4 py-2.5 text-xs font-semibold text-fg-3">Chats in this project</p>
          {chats.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-fg-3">No earlier chats yet.</p>
          ) : (
            <ul className="max-h-[50vh] overflow-y-auto py-1.5">
              {chats.map((c) => (
                <li key={c.id} className="group/row relative">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onOpen(c)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full cursor-pointer flex-col items-start gap-0.5 px-4 py-2 pr-10 text-left transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 disabled:cursor-not-allowed',
                      c.id === currentId && 'bg-accent-dim hover:bg-accent-dim',
                    )}
                  >
                    <span className="w-full truncate text-sm font-semibold text-fg">{c.title}</span>
                    <span className="text-xs text-fg-3">
                      {whenLabel(c.updatedAt)} · {c.messages.filter((m) => m.role === 'user').length} messages
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete "${c.title}"`}
                    disabled={disabled && c.id === currentId}
                    onClick={() => onDelete(c.id)}
                    className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-fg-3 opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover/row:opacity-100 hover:bg-surface-3 hover:text-fg focus-visible:opacity-100"
                  >
                    <X size={14} strokeWidth={2} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** A quiet dropdown for the composer: no box until you hover it. */
function ChipSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 cursor-pointer appearance-none rounded-full bg-transparent pr-7 pl-3 text-xs font-semibold text-fg-2 transition-colors duration-[var(--dur-fast)] outline-none hover:bg-surface-3 hover:text-fg focus-visible:bg-surface-3"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown size={13} strokeWidth={2} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-fg-3" aria-hidden />
    </span>
  )
}

/* ------------------------------------------------------------------ chat (shown on the home page) */

/** The conversation and its composer. Needs an open project; fills its container's height. */
export function ChatPanel() {
  const { model, setModel, folder: maybeFolder, setAgentStatus, agentStatus, access, setAccess, progress, selected } = useShell()
  const folder = maybeFolder! // only rendered with a project open
  // The project's own name once there is one (never the folder name, which may just be a user name).
  const projectName = progress.blueprint?.strategy?.productName ?? selected?.candidate.title ?? null
  const agent = agentForModel(model)
  const agentName = AGENT_NAMES[agent]
  const [chats, setChats] = useState<SavedChat[]>(() => loadChats(folder.path))
  const [chatId, setChatId] = useState(id)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  /** Replies that arrived while you watched: these are revealed as if streaming. */
  const [fresh, setFresh] = useState<Set<string>>(() => new Set())
  const [atBottom, setAtBottom] = useState(true)
  const scroller = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  // Real connection check against the local bridge (an external system).
  useEffect(() => {
    let cancelled = false
    async function check() {
      setAgentStatus('checking')
      try {
        await connectAgent(agent)
        if (!cancelled) setAgentStatus('connected')
      } catch {
        if (!cancelled) setAgentStatus('offline')
      }
    }
    check()
    return () => {
      cancelled = true
    }
  }, [agent, setAgentStatus])

  /** Scrolls to the newest message. Only on send or on request: a reply never drags the page down. */
  function scrollToEnd(smooth = true) {
    requestAnimationFrame(() => {
      const el = scroller.current
      if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    })
  }

  function persist(msgs: ChatMessage[], sid: string | undefined) {
    if (!msgs.some((m) => m.role === 'user')) return
    setChats(saveChat(folder.path, { id: chatId, title: titleFor(msgs), updatedAt: Date.now(), agent, sessionId: sid, messages: msgs }))
  }

  // Grow the composer with its content, up to ~8 lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [input])

  async function send(override?: string) {
    const text = (override ?? input).trim()
    if (!text || busy) return
    setInput('')
    const asked: ChatMessage[] = [...messages, { id: id(), role: 'user', text, at: time() }]
    setMessages(asked)
    persist(asked, sessionId)
    setBusy(true)
    scrollToEnd()
    let sid = sessionId
    let next: ChatMessage[]
    try {
      const data = await sendChat({ agent, model, message: text, folder: folder.path, access, sessionId })
      if (data.sessionId) sid = data.sessionId
      const reply: ChatMessage = { id: id(), role: 'agent', text: data.reply, at: time() }
      next = [reply]
      setFresh((f) => new Set(f).add(reply.id))
      if (data.blocked?.length)
        next.push({
          id: id(),
          role: 'notice',
          at: time(),
          text: `Blocked at "${ACCESS_LEVELS.find((a) => a.id === access)?.label}":\n${data.blocked.join('\n')}\nRaise the access level and ask again.`,
        })
    } catch (err) {
      const msg = (err as Error).message
      next = [
        {
          id: id(),
          role: 'error',
          at: time(),
          text: msg.startsWith('Folder not found') ? `${msg}\nThe folder may have moved. Use Open folder to pick it again.` : msg,
        },
      ]
    }
    const all = [...asked, ...next]
    setSessionId(sid)
    setMessages(all)
    persist(all, sid)
    setBusy(false)
  }

  function markHackathonSaved(messageId: string) {
    const all = messages.map((m) => (m.id === messageId ? { ...m, hackathonSaved: true } : m))
    setMessages(all)
    persist(all, sessionId)
  }

  function newConversation() {
    setChatId(id())
    setSessionId(undefined)
    setMessages([])
    setFresh(new Set())
    box.current?.focus()
  }

  function openChat(c: SavedChat) {
    setChatId(c.id)
    setMessages(c.messages)
    // Only the same agent can carry on the same session.
    setSessionId(c.agent === agent ? c.sessionId : undefined)
    setFresh(new Set())
    scrollToEnd(false)
  }

  function removeChat(chat: string) {
    setChats(deleteChat(folder.path, chat))
    if (chat === chatId) newConversation()
  }

  const empty = messages.length === 0

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="absolute top-3 right-6 z-10 flex items-center gap-1">
        {(chats.length > 0 || !empty) && (
          <HistoryMenu chats={chats} currentId={chatId} disabled={busy} onOpen={openChat} onDelete={removeChat} />
        )}
        {!empty && (
          <Button size="sm" variant="ghost" icon={SquarePen} disabled={busy} onClick={newConversation}>
            New chat
          </Button>
        )}
      </div>

      {/* conversation */}
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80)
        }}
      >
        <div className={cn('mx-auto flex min-h-full max-w-[760px] flex-col px-6', empty ? 'justify-center pb-10' : 'gap-7 pt-16 pb-8')}>
          {empty ? (
            <div className="flex flex-col items-center text-center">
              <MascotSvg size={64} animated />
              <h1 className="mt-5 text-xl font-bold tracking-tight text-balance">
                {projectName ? `What do you want to know about ${projectName}?` : 'What are we building today?'}
              </h1>
              <p className="mt-2 max-w-[48ch] text-[15px] text-fg-2">
                {!progress.hackathon && !projectName && "Share your hackathon and Mango will help you find an idea, plan it and build it. "}
                Mango reads your project folder. Change the access below to let it edit files or run commands.
              </p>
              <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
                {(progress.hackathon ? SUGGESTIONS : FIRST_STEPS).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="card card-hover cursor-pointer px-4 py-3.5 text-left text-sm font-medium text-fg-2 hover:text-fg"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => <Message key={m.id} m={m} stream={fresh.has(m.id)} onHackathonSaved={() => markHackathonSaved(m.id)} />)
          )}
          {busy && (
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
            </div>
          )}
        </div>
      </div>

      {!empty && !atBottom && (
        <div className="pointer-events-none relative z-10 -mt-12 flex justify-center pb-3">
          <button
            type="button"
            aria-label="Scroll to the latest message"
            onClick={() => scrollToEnd()}
            className="pointer-events-auto grid size-9 cursor-pointer place-items-center rounded-full border border-line-strong bg-surface-1 text-fg-2 shadow-card transition-colors duration-[var(--dur-fast)] hover:text-fg"
          >
            <ArrowDown size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>
      )}

      {/* composer */}
      <div className="shrink-0 px-6 pb-6">
        <form
          className="mx-auto max-w-[760px]"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          {agentStatus === 'offline' && (
            <p className="mb-2 flex items-center gap-2 px-1 text-xs text-err">
              <AlertTriangle size={13} strokeWidth={2} aria-hidden /> {agentName} is not reachable. Check it is installed, then reload.
            </p>
          )}
          <div className="rounded-[22px] border border-line-strong bg-surface-1 shadow-card transition-[border-color] duration-[var(--dur-fast)] focus-within:border-fg-3">
            <textarea
              ref={box}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder="Ask Mango..."
              aria-label="Message"
              className="no-ring block w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[15px] leading-6 placeholder:text-fg-3"
            />
            <div className="flex items-center gap-1 px-2.5 pb-2.5">
              <ChipSelect label="Model" value={model} options={models.map((m) => ({ value: m.id, label: m.label }))} onChange={setModel} />
              <ChipSelect<Access> label="Access" value={access} options={ACCESS_LEVELS.map((a) => ({ value: a.id, label: a.label }))} onChange={setAccess} />
              <button
                type="submit"
                aria-label="Send"
                disabled={!input.trim() || busy}
                className="ml-auto grid size-9 cursor-pointer place-items-center rounded-full bg-accent text-accent-fg transition-[background-color,transform,opacity] duration-[var(--dur-fast)] hover:-translate-y-px hover:bg-accent-hover disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-fg-3"
              >
                <ArrowUp size={18} strokeWidth={2.5} aria-hidden />
              </button>
            </div>
          </div>
          {access === 'full' && <p className="mt-2 px-1 text-xs text-warn">Full access: Mango edits files and runs commands without asking.</p>}
        </form>
      </div>
    </div>
  )
}
