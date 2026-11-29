import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { FolderOpen, PlugZap } from 'lucide-react'
import { AGENT_NAMES, agentForModel, useShell, type AgentId } from '../components/shell/shell-context'
import { Button, Page, PageHeader, Select, StatusDot } from '../components/ui'
import { ACCESS_LEVELS, connectAgent, type Access } from '../lib/agent'
import { cn } from '../lib/cn'
import { models } from '../mock/workspace'

/** One settings row: label + explanation on the left, control on the right. */
function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-3 border-b border-line py-6 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-1 text-sm text-fg-3">{hint}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export default function Settings() {
  const { model, setModel, folder, openFolderModal, agentStatus, setAgentStatus, access, setAccess } = useShell()
  const agent = agentForModel(model)
  const [result, setResult] = useState('')

  async function test(id: AgentId) {
    setAgentStatus('checking')
    setResult('')
    try {
      const { version } = await connectAgent(id)
      setAgentStatus('connected')
      setResult(version)
    } catch (e) {
      setAgentStatus('offline')
      setResult((e as Error).message)
    }
  }

  return (
    <Page>
      <div className="max-w-[960px]">
      <PageHeader eyebrow="workspace" title="Settings" description="Applies to this project. Saved locally." />

      <Row title="Agent" hint="The coding agent hackmate drives. It must be installed and logged in on this machine.">
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Agent">
          {(['claude', 'codex'] as AgentId[]).map((id) => (
            <label
              key={id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-sm border px-3 py-2.5 transition-colors duration-[var(--dur-fast)]',
                agent === id ? 'border-fg-3 bg-surface-2' : 'border-line hover:bg-surface-2',
              )}
            >
              <input
                type="radio"
                name="agent"
                checked={agent === id}
                onChange={() => setModel(id === 'codex' ? 'codex' : 'sonnet')}
                className="accent-[var(--color-accent)]"
              />
              <span className="flex-1 text-sm font-medium">{AGENT_NAMES[id]}</span>
              {agent === id && (
                <span className="flex items-center gap-1.5 text-xs text-fg-3">
                  <StatusDot tone={agentStatus === 'connected' ? 'ok' : agentStatus === 'offline' ? 'err' : 'neutral'} />
                  {agentStatus}
                </span>
              )}
            </label>
          ))}
          <div className="mt-1 flex items-center gap-3">
            <Button size="sm" icon={PlugZap} loading={agentStatus === 'checking'} onClick={() => test(agent)}>
              Test connection
            </Button>
            {result && (
              <span className={cn('truncate font-mono text-xs', agentStatus === 'offline' ? 'text-err' : 'text-fg-3')}>
                {result}
              </span>
            )}
          </div>
        </div>
      </Row>

      <Row title="Default model" hint="Also switchable from the top bar. Codex uses the Codex CLI.">
        <Select
          className="w-56"
          aria-label="Default model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          options={models.map((m) => ({ value: m.id, label: m.label }))}
        />
      </Row>

      <Row title="Access level" hint="What the agent may do in the project folder. Applies to Chat.">
        <div className="flex flex-col gap-2">
          <Select
            className="w-56"
            aria-label="Access level"
            value={access}
            onChange={(e) => setAccess(e.target.value as Access)}
            options={ACCESS_LEVELS.map((a) => ({ value: a.id, label: a.label }))}
          />
          <p className={cn('text-xs', access === 'full' ? 'text-warn' : 'text-fg-3')}>
            {ACCESS_LEVELS.find((a) => a.id === access)?.hint}
          </p>
        </div>
      </Row>

      <Row title="Project folder" hint="The agent works inside this folder only.">
        <div className="flex flex-wrap items-center gap-3">
          <code className="min-w-0 truncate rounded-sm border border-line px-2 py-1 text-xs text-fg-2">{folder?.path ?? 'No project open'}</code>
          <Button size="sm" icon={FolderOpen} onClick={openFolderModal} kbd="Ctrl O">
            Change
          </Button>
        </div>
      </Row>

      <Row title="Appearance" hint="Dark only, by design. One accent, one typeface.">
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-y-2 text-sm">
          <dt className="text-fg-3">Theme</dt>
          <dd>Dark</dd>
          <dt className="text-fg-3">Accent</dt>
          <dd className="flex items-center gap-2">
            <span className="size-3 rounded-sm bg-accent" aria-hidden />
            <span className="font-mono text-xs">#e3e3e3</span>
          </dd>
          <dt className="text-fg-3">Typeface</dt>
          <dd>Satoshi</dd>
          <dt className="text-fg-3">Motion</dt>
          <dd>Follows your system's reduced-motion setting</dd>
        </dl>
        <Link to="/styleguide" className="mt-4 inline-block text-sm text-fg-2 underline decoration-line-strong underline-offset-4 hover:text-fg">
          Open the styleguide
        </Link>
      </Row>
      </div>
    </Page>
  )
}
