// The problem chat (replaces twists): talk the run's problems through with the
// agent, get ideas, and choose any reworked version it suggests. The chat is
// saved on the server per run, so it is all still there after a reload.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, RotateCcw, SquarePen } from 'lucide-react'
import type { ChatMessage, ChatProposal } from '../../../shared/finder/chat'
import { ChatWelcome, Composer, MangoMessage, MangoThinking, UserBubble } from '../../components/chat/ChatParts'
import { clock } from '../../lib/clock'
import { Button, Drawer } from '../../components/ui'
import type { ProblemChatHandle } from './use-problem-chat'

/** Starters shown on an empty chat. The old twist directions live on here as one-click prompts. */
const STARTERS = [
  'Which of these fits our team best, and why?',
  'Make the top pick more technical: what would the core be?',
  'Make one of these more local: a place or community we can reach.',
  'What would a winning two-minute demo look like for the top pick?',
]

function ProposalCard({
  p,
  baseTitle,
  chosen,
  busy,
  onChoose,
}: {
  p: ChatProposal
  baseTitle: string | undefined
  chosen: boolean
  busy: boolean
  onChoose: () => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="card mt-4 p-4">
      <p className="text-xs text-fg-3">
        suggested version
        {baseTitle && (
          <>
            {' · of '}
            <span className="text-fg-2">{baseTitle}</span>
          </>
        )}
      </p>
      <p className="mt-1.5 text-base font-bold tracking-tight">{p.title}</p>
      <p className="mt-1 text-sm text-fg-2">{p.oneLiner}</p>
      <div className="mt-3 border-t border-line pt-3">
        <p className="text-xs text-fg-3">what changed</p>
        <p className="mt-0.5 text-sm text-fg-2">{p.whatChanged}</p>
      </div>
      {open && (
        <dl className="mt-3 flex flex-col gap-3 border-t border-line pt-3 text-sm">
          {(
            [
              ['the problem in full', p.statement],
              ['who', p.who],
              ['what they do today', p.currentWorkaround],
              ['your angle', p.angleNote],
              ['what the judge sees in two minutes', p.demoGoldenPath],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-fg-3">{label}</dt>
              <dd className="mt-0.5 text-fg-2">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button size="sm" variant={chosen ? 'secondary' : 'primary'} icon={chosen ? Check : undefined} loading={busy} onClick={onChoose}>
          {chosen ? 'Chosen · open Blueprint' : 'Choose this version'}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Less' : 'Details'}
        </Button>
      </div>
    </div>
  )
}

function Message({
  m,
  titles,
  chosenId,
  busyId,
  onChoose,
  stream,
}: {
  m: ChatMessage
  stream: boolean
  titles: Map<string, string>
  chosenId: string | null
  busyId: string | null
  onChoose: (p: ChatProposal) => void
}) {
  if (m.role === 'user') return <UserBubble text={m.text} />
  return (
    <MangoMessage text={m.text} at={clock(m.at)} stream={stream}>
      {m.proposals.map((p) => (
        <ProposalCard
          key={p.id}
          p={p}
          baseTitle={titles.get(p.baseCandidateId)}
          chosen={chosenId === p.id}
          busy={busyId === p.id}
          onChoose={() => onChoose(p)}
        />
      ))}
    </MangoMessage>
  )
}

export function ProblemChat({
  open,
  onClose,
  handle,
  draft,
  setDraft,
  titles,
  chosenId,
  busyId,
  onChoose,
}: {
  open: boolean
  onClose: () => void
  handle: ProblemChatHandle
  /** The composer text lives with the caller, so "Discuss" on a card can prefill it. */
  draft: string
  setDraft: (s: string) => void
  /** Candidate titles by id, to name what a proposal is based on. */
  titles: Map<string, string>
  chosenId: string | null
  busyId: string | null
  onChoose: (p: ChatProposal) => void
}) {
  const { chat, error, send, retry, cancel, clear } = handle
  const [sending, setSending] = useState(false)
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
    if (await send(t)) setDraft('')
    setSending(false)
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Talk it through"
    >
      <div className="flex h-full flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-2 pb-5">
          {messages.length === 0 && !thinking && (
            <ChatWelcome
              title="What do you want to change?"
              hint="Ask about these problems, get ideas, or ask Mango for a reworked version you can choose."
              starters={STARTERS}
              disabled={sending}
              onPick={(s) => void submit(s)}
            />
          )}

          {messages.map((m) => (
            <Message key={m.id} m={m} stream={Date.parse(m.at) > openedAt} titles={titles} chosenId={chosenId} busyId={busyId} onChoose={onChoose} />
          ))}

          {thinking && <MangoThinking onStop={cancel} />}

          {chat?.status === 'failed' && chat.error && (
            <div className="flex items-start gap-2 rounded-md bg-err-dim px-3 py-2.5 text-sm" role="alert">
              <AlertTriangle size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-warn" aria-hidden />
              <div className="min-w-0">
                <p className="text-fg-2">{chat.error}</p>
                {messages.at(-1)?.role === 'user' && (
                  <Button size="sm" variant="ghost" icon={RotateCcw} className="mt-1 -ml-2" onClick={retry}>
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

        <div className="shrink-0 px-4 pb-4">
          <Composer
            value={draft}
            onChange={setDraft}
            onSubmit={() => void submit()}
            placeholder="Ask about a problem, or how to change it"
            busy={thinking}
            sending={sending}
            focus={open}
            extra={
              messages.length > 0 && (
                <Button type="button" size="sm" variant="ghost" icon={SquarePen} disabled={thinking} onClick={clear}>
                  New chat
                </Button>
              )
            }
          />
        </div>
      </div>
    </Drawer>
  )
}
