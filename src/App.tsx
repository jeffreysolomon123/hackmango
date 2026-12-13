import { useEffect, useRef, useState } from 'react'
import './App.css'

type Agent = 'claude' | 'codex' | 'antigravity'
type Message = { role: 'user' | 'agent' | 'error' | 'notice'; text: string }

const AGENT_NAMES: Record<Agent, string> = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }

const CLAUDE_MODELS = [
  { id: '', label: 'Default model' },
  { id: 'claude-fable-5-2', label: 'Fable 5.2' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
]

async function post<T>(url: string, body: unknown = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error ?? 'Request failed')
  return data
}

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path

type Access = 'read' | 'edit' | 'full'
type Settings = { model: string; access: Access }

const ACCESS_LEVELS: { id: Access; label: string; hint: string }[] = [
  { id: 'read', label: 'Read only', hint: 'Can look at files, but not change anything.' },
  { id: 'edit', label: 'Edit files', hint: 'Can create and edit files, but not run commands.' },
  { id: 'full', label: 'Full access', hint: 'Can edit files and run commands (npm, git…) without asking.' },
]

function Sidebar(props: {
  folder: string
  setFolder: (f: string) => void
  agent: Agent | null
  onDisconnect: () => void
  settings: Settings
  setSettings: (s: Settings) => void
  busy: boolean
}) {
  const { folder, setFolder, agent, onDisconnect, settings, setSettings, busy } = props
  const [picking, setPicking] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')

  async function openFolder() {
    setPicking(true)
    setError('')
    try {
      const { path } = await post<{ path: string }>('/api/pick-folder')
      if (path) setFolder(path)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPicking(false)
    }
  }

  async function useTypedPath(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      const { path } = await post<{ path: string }>('/api/check-folder', { path: typed })
      setFolder(path)
      setTyped('')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <aside className="sidebar">
      <div className="brand">HackMate</div>

      <section>
        <h2>Project</h2>
        <button className="primary" onClick={openFolder} disabled={picking || busy}>
          {picking ? 'Choose a folder…' : 'Open project folder'}
        </button>
        {folder ? (
          <div className="folder" title={folder}>
            <strong>{folderName(folder)}</strong>
            <span>{folder}</span>
          </div>
        ) : (
          <p className="muted">No folder open</p>
        )}
        <form className="path-form" onSubmit={useTypedPath}>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="…or paste a folder path" />
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      {agent && (
        <section>
          <h2>Agent</h2>
          <div className="agent-name">
            <span className="dot" /> {AGENT_NAMES[agent]}
          </div>
          {agent === 'claude' && (
            <label className="field">
              Model
              <select
                value={settings.model}
                onChange={(e) => setSettings({ ...settings, model: e.target.value })}
                disabled={busy}
              >
                {CLAUDE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Access
            <select
              value={settings.access}
              onChange={(e) => setSettings({ ...settings, access: e.target.value as Access })}
              disabled={busy}
            >
              {ACCESS_LEVELS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <p className={`hint ${settings.access === 'full' ? 'warn' : ''}`}>
            {ACCESS_LEVELS.find((a) => a.id === settings.access)?.hint}
          </p>
          <button className="secondary" onClick={onDisconnect} disabled={busy}>
            Disconnect
          </button>
        </section>
      )}
    </aside>
  )
}

function ConnectPanel({ onConnected }: { onConnected: (agent: Agent) => void }) {
  const [loading, setLoading] = useState<Agent | null>(null)
  const [error, setError] = useState('')

  async function connect(agent: Agent) {
    setLoading(agent)
    setError('')
    try {
      await post('/api/connect', { agent })
      onConnected(agent)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className="connect">
      <h1>Connect an agent</h1>
      <p className="muted">Choose which coding agent to chat with.</p>
      <div className="connect-buttons">
        {(Object.keys(AGENT_NAMES) as Agent[]).map((agent) => (
          <button className="primary" key={agent} onClick={() => connect(agent)} disabled={loading !== null}>
            {loading === agent ? 'Connecting…' : `Connect to ${AGENT_NAMES[agent]}`}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function Chat(props: { agent: Agent; folder: string; settings: Settings; busy: boolean; setBusy: (b: boolean) => void }) {
  const { agent, folder, settings, busy, setBusy } = props
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const sessionId = useRef<string | undefined>(undefined)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const text = input.trim()
    if (!text || busy || !folder) return
    setInput('')
    setMessages((m) => [...m, { role: 'user', text }])
    setBusy(true)
    try {
      const data = await post<{ reply: string; sessionId?: string; blocked?: string[] }>('/api/chat', {
        agent,
        message: text,
        folder,
        sessionId: sessionId.current,
        model: settings.model || undefined,
        access: settings.access,
      })
      sessionId.current = data.sessionId ?? sessionId.current
      const replies: Message[] = [{ role: 'agent', text: data.reply }]
      if (data.blocked?.length) {
        replies.push({
          role: 'notice',
          text:
            `Blocked by the current access level (${settings.access}):\n• ${data.blocked.join('\n• ')}\n` +
            `Raise "Access" in the sidebar and ask again to allow this.`,
        })
      }
      setMessages((m) => [...m, ...replies])
    } catch (err) {
      setMessages((m) => [...m, { role: 'error', text: (err as Error).message }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="chat">
      <header>
        <span>
          <strong>{AGENT_NAMES[agent]}</strong>
          {folder && <span className="muted"> · {folderName(folder)}</span>}
        </span>
      </header>
      <div className="messages">
        {messages.length === 0 && (
          <p className="empty">
            {folder
              ? `Ask ${AGENT_NAMES[agent]} anything about ${folderName(folder)}.`
              : 'Open a project folder from the sidebar to start.'}
          </p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.text}
          </div>
        ))}
        {busy && <div className="msg agent thinking">Thinking…</div>}
        <div ref={bottom} />
      </div>
      <form onSubmit={send}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={folder ? 'Type your message…' : 'Open a project folder first'}
          disabled={!folder}
          autoFocus
        />
        <button className="primary" type="submit" disabled={busy || !folder || !input.trim()}>
          Send
        </button>
      </form>
    </div>
  )
}

export default function App() {
  const [agent, setAgent] = useState<Agent | null>(null)
  const [folder, setFolder] = useState('')
  const [settings, setSettings] = useState<Settings>({ model: '', access: 'read' })
  const [busy, setBusy] = useState(false)

  return (
    <div className="dashboard">
      <Sidebar
        folder={folder}
        setFolder={setFolder}
        agent={agent}
        onDisconnect={() => setAgent(null)}
        settings={settings}
        setSettings={setSettings}
        busy={busy}
      />
      <main>
        {agent ? (
          // A new folder or agent starts a fresh conversation.
          <Chat key={`${agent}|${folder}`} agent={agent} folder={folder} settings={settings} busy={busy} setBusy={setBusy} />
        ) : (
          <ConnectPanel onConnected={setAgent} />
        )}
      </main>
    </div>
  )
}
