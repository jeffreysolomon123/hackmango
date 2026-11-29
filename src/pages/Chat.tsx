import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { AlertTriangle, ArrowUp, Check, Copy, FolderOpen, MessageSquarePlus, Wrench } from 'lucide-react'
import { AGENT_NAMES, agentForModel, useShell } from '../components/shell/shell-context'
import { Button, EmptyState, Kbd, Page, Select, StatusDot, Truncate } from '../components/ui'
import { ACCESS_LEVELS, connectAgent, sendChat, type Access } from '../lib/agent'
import { cn } from '../lib/cn'
import { sampleThread } from '../mock/chat'
import { models } from '../mock/workspace'
import type { ChatMessage } from './chat-types'

const time = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
let nextId = 0
const id = () => `m${++nextId}`

/* ------------------------------------------------------------------ message rendering */

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="my-3 overflow-hidden rounded-md border border-line bg-bg">
      <div className="flex h-8 items-center justify-between border-b border-line pr-1 pl-3">
        <span className="font-mono text-xs text-fg-3">{lang || 'text'}</span>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? Check : Copy}
          onClick={() => {
            navigator.clipboard?.writeText(code).catch(() => {})
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="overflow-x-auto px-3 py-3 text-xs leading-5 text-fg">
        <code>{code}</code>
      </pre>
    </div>
  )
}

/** Inline `code` inside prose. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`)/g).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') ? (
      <code key={i} className="rounded-sm bg-surface-2 px-1 py-px text-xs text-fg">
        {part.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

/** Minimal markdown: fenced code blocks and inline code. Everything else stays plain text. */
function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const fence = /```(\w*)\n([\s\S]*?)```/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = fence.exec(text))) {
    if (m.index > last) parts.push(<p key={last} className="whitespace-pre-wrap">{inline(text.slice(last, m.index).trim())}</p>)
    parts.push(<CodeBlock key={m.index + 'c'} lang={m[1]} code={m[2].replace(/\n$/, '')} />)
    last = fence.lastIndex
  }
  if (last < text.length) parts.push(<p key={last} className="whitespace-pre-wrap">{inline(text.slice(last).trim())}</p>)
  return <>{parts}</>
}

function Message({ m, agentName }: { m: ChatMessage; agentName: string }) {
  if (m.role === 'user')
    return (
      <div className="flex justify-end">
        <div className="max-w-[78%] rounded-md bg-surface-3 px-3.5 py-2.5 text-sm whitespace-pre-wrap">{m.text}</div>
      </div>
    )
  if (m.role === 'tool')
    return (
      <p className="flex items-start gap-2 pl-0.5 font-mono text-xs text-fg-3">
        <Wrench size={12} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
        <span>{m.text}</span>
      </p>
    )
  if (m.role === 'error' || m.role === 'notice')
    return (
      <div className="flex items-start gap-2 text-sm">
        <AlertTriangle
          size={14}
          strokeWidth={1.75}
          className={cn('mt-0.5 shrink-0', m.role === 'error' ? 'text-err' : 'text-warn')}
          aria-hidden
        />
        <p className={cn('whitespace-pre-wrap', m.role === 'error' ? 'text-err' : 'text-fg-2')}>{m.text}</p>
      </div>
    )
  return (
    <div>
      <p className="mb-1 text-xs text-fg-3">
        <span className="font-medium text-fg-2">{agentName}</span> · {m.at}
      </p>
      <div className="max-w-[72ch] text-sm leading-6 text-fg">
        <RichText text={m.text} />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ page */

/** A new folder or agent starts a new conversation: remount the chat. */
export default function ChatPage() {
  const { model, folder, projectLoading, openFolderModal } = useShell()
  // "New chat" in the sidebar navigates here with a fresh state value.
  const fresh = (useLocation().state as { fresh?: number } | null)?.fresh ?? 0
  if (!folder)
    return (
      <Page>
        {!projectLoading && (
          <div className="max-w-[720px]">
            <EmptyState
              icon={FolderOpen}
              title="Open a project folder to chat"
              description="The agent runs inside the project folder, so it can read your code. Pick the folder you are building in."
              action={
                <Button variant="primary" size="sm" icon={FolderOpen} onClick={openFolderModal}>
                  Open folder
                </Button>
              }
            />
          </div>
        )}
      </Page>
    )
  return <Chat key={`${agentForModel(model)}|${folder.path}|${fresh}`} />
}

function Chat() {
  const { model, setModel, folder: maybeFolder, openFolderModal, agentStatus, setAgentStatus, access, setAccess } = useShell()
  const folder = maybeFolder! // ChatPage only renders this with a project open
  const agent = agentForModel(model)
  const agentName = AGENT_NAMES[agent]
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState('')
  const [sessionId, setSessionId] = useState<string | undefined>(undefined)
  const bottom = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  // Real connection check against the local bridge (an external system).
  useEffect(() => {
    let cancelled = false
    async function check() {
      setAgentStatus('checking')
      try {
        const res = await connectAgent(agent)
        if (cancelled) return
        setVersion(res.version)
        setAgentStatus('connected')
      } catch {
        if (cancelled) return
        setVersion('')
        setAgentStatus('offline')
      }
    }
    check()
    return () => {
      cancelled = true
    }
  }, [agent, setAgentStatus])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  // Grow the composer with its content, up to ~8 lines.
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [input])

  async function send() {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    setMessages((m) => [...m, { id: id(), role: 'user', text, at: time() }])
    setBusy(true)
    try {
      const data = await sendChat({ agent, model, message: text, folder: folder.path, access, sessionId })
      if (data.sessionId) setSessionId(data.sessionId)
      const next: ChatMessage[] = [{ id: id(), role: 'agent', text: data.reply, at: time() }]
      if (data.blocked?.length)
        next.push({
          id: id(),
          role: 'notice',
          at: time(),
          text: `Blocked at "${ACCESS_LEVELS.find((a) => a.id === access)?.label}":\n${data.blocked.join('\n')}\nRaise the access level and ask again.`,
        })
      setMessages((m) => [...m, ...next])
    } catch (err) {
      const msg = (err as Error).message
      setMessages((m) => [
        ...m,
        {
          id: id(),
          role: 'error',
          at: time(),
          text: msg.startsWith('Folder not found')
            ? `${msg}\nThe folder may have moved. Use Open folder to pick it again.`
            : msg,
        },
      ])
    } finally {
      setBusy(false)
    }
  }

  const empty = messages.length === 0

  return (
    <div className="flex h-full min-h-0">
      {/* conversation */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[860px] flex-col gap-6 px-8 pt-8 pb-6">
            {empty ? (
              <div className="pt-10">
                <p className="text-xs text-fg-3">chat · {folder.name}</p>
                <h1 className="mt-2 text-xl font-bold tracking-tight">Ask {agentName} about this project</h1>
                <p className="mt-2 max-w-[56ch] text-base text-fg-2">
                  Messages go to the agent running on this machine, inside the project folder. It can read files;
                  raise the access level to let it edit or run commands.
                </p>
                <ul className="mt-6 flex flex-col border-t border-line">
                  {[
                    'Summarise this codebase in five bullets',
                    'What would break if the county feed is down?',
                    'Write a seed script with 20 fake gauge readings',
                  ].map((s) => (
                    <li key={s}>
                      <button
                        type="button"
                        onClick={() => {
                          setInput(s)
                          box.current?.focus()
                        }}
                        className="w-full cursor-pointer border-b border-line py-2.5 text-left text-sm text-fg-2 transition-colors duration-[var(--dur-fast)] hover:text-fg"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
                <Button variant="ghost" size="sm" className="mt-4 -ml-2" onClick={() => setMessages(sampleThread)}>
                  Load sample thread
                </Button>
              </div>
            ) : (
              messages.map((m) => <Message key={m.id} m={m} agentName={agentName} />)
            )}
            {busy && (
              <p className="flex items-center gap-2 text-xs text-fg-3" role="status">
                <StatusDot tone="warn" /> {agentName} is working…
              </p>
            )}
            <div ref={bottom} />
          </div>
        </div>

        {/* composer */}
        <div className="border-t border-line">
          <form
            className="mx-auto max-w-[860px] px-8 py-4"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <div className="rounded-md border border-line-strong bg-surface-2 transition-[border-color,box-shadow] duration-[var(--dur-fast)] focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--color-accent-dim)]">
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
                placeholder={`Message ${agentName}…`}
                aria-label="Message"
                className="block max-h-45 w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm outline-none placeholder:text-fg-3 focus-visible:outline-none"
              />
              <div className="flex items-center gap-2 px-2 pb-2">
                <Select
                  selectSize="sm"
                  aria-label="Model"
                  className="w-28"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  options={models.map((m) => ({ value: m.id, label: m.label }))}
                />
                <span className="hidden items-center gap-1 text-xs text-fg-3 sm:flex">
                  <Kbd>Enter</Kbd> send · <Kbd>Shift</Kbd>
                  <Kbd>Enter</Kbd> new line
                </span>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  iconOnly
                  icon={ArrowUp}
                  loading={busy}
                  disabled={!input.trim()}
                  aria-label="Send"
                  className="ml-auto"
                />
              </div>
            </div>
          </form>
        </div>
      </div>

      {/* context */}
      <aside className="hidden w-72 shrink-0 flex-col gap-6 overflow-y-auto border-l border-line px-5 py-6 lg:flex" aria-label="Context">
        <section>
          <p className="text-xs text-fg-3">project folder</p>
          <p className="mt-1 text-sm font-medium">{folder.name}</p>
          <div className="text-xs text-fg-3">
            <Truncate text={folder.path} mono />
          </div>
          <Button size="sm" variant="ghost" icon={FolderOpen} className="mt-2 -ml-2" onClick={openFolderModal}>
            Change folder
          </Button>
        </section>

        <section className="border-t border-line pt-5">
          <p className="text-xs text-fg-3">agent</p>
          <p className="mt-1 flex items-center gap-2 text-sm font-medium">
            <StatusDot tone={agentStatus === 'connected' ? 'ok' : agentStatus === 'offline' ? 'err' : 'neutral'} />
            {agentName}
            <span className="font-normal text-fg-3">{agentStatus}</span>
          </p>
          {version && <p className="mt-0.5 font-mono text-xs text-fg-3">{version}</p>}
          {agentStatus === 'offline' && (
            <p className="mt-1 text-xs text-err">Not found. Is it installed, and is the bridge running (npm run dev)?</p>
          )}
        </section>

        <section className="border-t border-line pt-5">
          <label className="text-xs text-fg-3" htmlFor="access">
            access
          </label>
          <Select
            id="access"
            className="mt-1.5"
            selectSize="sm"
            value={access}
            onChange={(e) => setAccess(e.target.value as Access)}
            options={ACCESS_LEVELS.map((a) => ({ value: a.id, label: a.label }))}
          />
          <p className={cn('mt-1.5 text-xs', access === 'full' ? 'text-warn' : 'text-fg-3')}>
            {ACCESS_LEVELS.find((a) => a.id === access)?.hint}
          </p>
        </section>

        <section className="border-t border-line pt-5">
          <p className="text-xs text-fg-3">session</p>
          <p className="mt-1 font-mono text-xs text-fg-2">{sessionId ? sessionId.slice(0, 8) : 'new'}</p>
          <Button
            size="sm"
            variant="ghost"
            icon={MessageSquarePlus}
            className="mt-2 -ml-2"
            disabled={empty || busy}
            onClick={() => {
              setSessionId(undefined)
              setMessages([])
            }}
          >
            New conversation
          </Button>
        </section>
      </aside>
    </div>
  )
}
