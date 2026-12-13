import { createContext, useContext } from 'react'
import type { SelectedProblem } from '../../../shared/finder/schemas'
import type { AgentStatusInfo, ProjectInfo } from '../../lib/finder-api'
import type { Progress } from '../../lib/progress'

/** read: look only · edit: write files · full: also run commands. Mirrors server/routes/chat.ts. */
export type Access = 'read' | 'edit' | 'full'

export type AgentId = 'claude' | 'codex' | 'antigravity'
export type AgentStatus = 'connected' | 'checking' | 'offline'

export const AGENT_IDS: AgentId[] = ['claude', 'codex', 'antigravity']
export const AGENT_NAMES: Record<AgentId, string> = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' }

/** Shell agent ids <-> the server's agent names (config.defaultAgent). */
export const SERVER_AGENT: Record<AgentId, 'claude-code' | 'codex' | 'antigravity'> = { claude: 'claude-code', codex: 'codex', antigravity: 'antigravity' }
export const agentFromServer = (name: string): AgentId => (name === 'codex' ? 'codex' : name === 'antigravity' ? 'antigravity' : 'claude')

/** The model each agent starts on when you switch to it. */
export const DEFAULT_MODEL: Record<AgentId, string> = { claude: 'sonnet', codex: 'codex', antigravity: 'antigravity' }

/**
 * The top-bar model choice also decides the agent: "codex" means the Codex CLI,
 * "antigravity" the Antigravity CLI. Switching it switches the agent that runs everything.
 */
export const agentForModel = (model: string): AgentId => (model === 'codex' ? 'codex' : model === 'antigravity' ? 'antigravity' : 'claude')

export type ShellState = {
  collapsed: boolean
  setCollapsed: (v: boolean) => void
  /** The project folder the server has open; null until one is opened. */
  folder: ProjectInfo | null
  /** True until the first GET /api/project answers (or fails). */
  projectLoading: boolean
  openProject: (path: string) => Promise<void>
  model: string
  setModel: (m: string) => void
  /** Chat's own connection check (POST /api/connect). */
  agentStatus: AgentStatus
  setAgentStatus: (s: AgentStatus) => void
  /** The Finder agent's status (GET /api/agent/status); null until known. */
  agent: AgentStatusInfo | null
  refreshAgent: () => Promise<void>
  /** The problem handed to Blueprint, if any. */
  selected: SelectedProblem | null
  refreshSelected: () => Promise<void>
  /** Hackathon details have been confirmed for this project (.hackmango/hackathon.json). */
  hackathonConfirmed: boolean
  refreshHackathon: () => Promise<void>
  access: Access
  setAccess: (a: Access) => void
  openFolderModal: () => void
  /** Where the open project is in the pipeline (hackathon, problem, blueprint, build, deck). */
  progress: Progress
  progressLoaded: boolean
  refreshProgress: () => Promise<void>
}

export const ShellContext = createContext<ShellState | null>(null)

export function useShell() {
  const ctx = useContext(ShellContext)
  if (!ctx) throw new Error('useShell must be used inside <AppShell>')
  return ctx
}
