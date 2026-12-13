import { useState, type ReactNode } from 'react'
import { FolderOpen, PlugZap } from 'lucide-react'
import { AGENT_IDS, AGENT_NAMES, agentForModel, DEFAULT_MODEL, useShell, type AgentId } from '../components/shell/shell-context'
import { Button, Page, PageHeader, Select, StatusDot } from '../components/ui'
import { Segmented } from '../components/ui/Segmented'
import { setThemeChoice, useTheme, type ThemeChoice } from '../lib/theme'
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
  const theme = useTheme()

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

      <Row title="Agent" hint="The coding agent that runs every step: Details, Idea, Plan, Build, Deck and the chats. It must be installed and logged in on this machine.">
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Agent">
          {AGENT_IDS.map((id) => (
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
                onChange={() => setModel(DEFAULT_MODEL[id])}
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

      <Row
        title="Default model"
        hint="Also switchable from the top bar. Codex and Antigravity use their CLI's own default model; set per-tier models under agentModels in ~/.hackmango/config.json."
      >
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

      <Row title="Theme" hint="Saved in this browser. System follows your computer's setting.">
        <Segmented<ThemeChoice>
          label="Theme"
          value={theme.choice}
          onChange={setThemeChoice}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'System' },
          ]}
        />
      </Row>
      </div>
    </Page>
  )
}
