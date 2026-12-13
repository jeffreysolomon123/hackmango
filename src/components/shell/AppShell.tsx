import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import type { SelectedProblem } from '../../../shared/finder/schemas'
import { agentApi, projectApi, type AgentStatusInfo, type ProjectInfo } from '../../lib/finder-api'
import { intakeApi } from '../../lib/intake-api'
import { FolderModal } from './FolderModal'
import { useProgress } from '../../lib/progress'
import { useSystemThemeSync } from '../../lib/theme'
import { refreshTokenStats } from '../../lib/tokens'
import { problemKeyOf } from '../../../shared/blueprint/schemas'
import { agentForModel, agentFromServer, DEFAULT_MODEL, SERVER_AGENT, ShellContext, type Access, type AgentStatus, type ShellState } from './shell-context'
import { Sidebar } from './Sidebar'

const COLLAPSE_KEY = 'hackmate.sidebar.collapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

export function AppShell() {
  const location = useLocation()
  useSystemThemeSync()
  const [collapsed, setCollapsedState] = useState(readCollapsed)
  const [folder, setFolder] = useState<ProjectInfo | null>(null)
  const [projectLoading, setProjectLoading] = useState(true)
  const [model, setModelState] = useState('sonnet')
  const [agentStatus, setAgentStatus] = useState<AgentStatus>('checking')
  const [agent, setAgent] = useState<AgentStatusInfo | null>(null)
  const [selected, setSelected] = useState<SelectedProblem | null>(null)
  const [hackathonConfirmed, setHackathonConfirmed] = useState(false)
  const [access, setAccess] = useState<Access>('read')
  const [folderOpen, setFolderOpen] = useState(false)

  const refreshAgent = useCallback(async () => {
    try {
      const s = await agentApi.status(true)
      setAgent(s)
      setAgentStatus(s.installed && s.loggedIn !== false ? 'connected' : 'offline')
    } catch {
      setAgent(null)
      setAgentStatus('offline')
    }
  }, [])

  // Picking a model of another agent switches the agent that runs everything (saved on the server).
  const setModel = useCallback(
    (m: string) => {
      const next = agentForModel(m)
      const switching = next !== agentForModel(model)
      setModelState(m)
      if (!switching) return
      setAgentStatus('checking')
      agentApi
        .select(SERVER_AGENT[next])
        .then(({ status }) => {
          setAgent(status)
          setAgentStatus(status.installed && status.loggedIn !== false ? 'connected' : 'offline')
          refreshTokenStats() // projections follow the agent
        })
        .catch(() => setAgentStatus('offline'))
    },
    [model],
  )

  const refreshHackathon = useCallback(async () => {
    try {
      setHackathonConfirmed(!!(await intakeApi.get()).confirmed)
    } catch {
      setHackathonConfirmed(false)
    }
  }, [])

  const refreshSelected = useCallback(async () => {
    try {
      setSelected((await projectApi.selected()).selected)
    } catch {
      setSelected(null)
    }
    // Choosing a problem means its run's hackathon details were confirmed too.
    void refreshHackathon()
  }, [refreshHackathon])

  // Which project does the server have open? Then the agent status and any chosen problem.
  useEffect(() => {
    let cancelled = false
    projectApi
      .get()
      .then(({ project }) => {
        if (cancelled) return
        setFolder(project)
        // No project yet (first run, or `hackmango` started outside a project): ask for one.
        if (!project) setFolderOpen(true)
      })
      .catch(() => {})
      .finally(() => !cancelled && setProjectLoading(false))
    agentApi
      .status()
      .then((s) => {
        if (cancelled) return
        setAgent(s)
        setAgentStatus(s.installed && s.loggedIn !== false ? 'connected' : 'offline')
      })
      .catch(() => !cancelled && setAgentStatus('offline'))
    // Start on the agent the server is set to.
    agentApi
      .current()
      .then(({ agent: a }) => {
        if (cancelled) return
        const id = agentFromServer(a)
        setModelState((m) => (agentForModel(m) === id ? m : DEFAULT_MODEL[id]))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  // The chosen problem belongs to the open project; re-read it when the project changes.
  useEffect(() => {
    if (!folder) return
    let cancelled = false
    projectApi
      .selected()
      .then((r) => !cancelled && setSelected(r.selected))
      .catch(() => !cancelled && setSelected(null))
    intakeApi
      .get()
      .then((r) => !cancelled && setHackathonConfirmed(!!r.confirmed))
      .catch(() => !cancelled && setHackathonConfirmed(false))
    return () => {
      cancelled = true
    }
  }, [folder])
  const selectedForProject = folder ? selected : null
  const hackathonForProject = !!folder && hackathonConfirmed
  // Pipeline progress for the sidebar and Overview; re-read on every page change.
  const progressKey = `${folder?.path ?? ''}|${selectedForProject ? problemKeyOf(selectedForProject) : ''}|${hackathonForProject}|${location.pathname}`
  const { progress, loaded: progressLoaded, refresh: refreshProgress } = useProgress(!!folder, !!selectedForProject, progressKey)

  const openProject = useCallback(async (path: string) => {
    const { project } = await projectApi.open(path)
    setFolder({ path: project.path, name: project.name })
  }, [])

  // Persist the collapsed state (per viewer, best effort).
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0')
    } catch {
      /* storage unavailable: keep it in memory only */
    }
  }, [collapsed])

  // Keyboard: "[" toggles the sidebar, Ctrl/Cmd+O opens the folder picker.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        setFolderOpen(true)
      } else if (e.key === '[' && !e.ctrlKey && !e.metaKey && !isTyping(e.target)) {
        setCollapsedState((c) => !c)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const state: ShellState = useMemo(
    () => ({
      collapsed,
      setCollapsed: setCollapsedState,
      folder,
      projectLoading,
      openProject,
      model,
      setModel,
      agentStatus,
      setAgentStatus,
      agent,
      refreshAgent,
      selected: selectedForProject,
      refreshSelected,
      hackathonConfirmed: hackathonForProject,
      refreshHackathon,
      access,
      setAccess,
      openFolderModal: () => setFolderOpen(true),
      progress,
      progressLoaded,
      refreshProgress,
    }),
    [collapsed, folder, projectLoading, openProject, model, setModel, agentStatus, agent, refreshAgent, selectedForProject, refreshSelected, hackathonForProject, refreshHackathon, access, progress, progressLoaded, refreshProgress],
  )

  return (
    <ShellContext.Provider value={state}>
      {/* white sidebar on the left, pages on the warm canvas */}
      <div className="flex h-screen min-w-0 overflow-hidden bg-bg">
        <Sidebar />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <div key={location.pathname} className="reveal h-full">
            <Outlet />
          </div>
        </main>
      </div>
      <FolderModal
        key={folderOpen ? 'open' : 'closed'}
        open={folderOpen}
        current={folder}
        onClose={() => setFolderOpen(false)}
        onOpen={async (path) => {
          await openProject(path)
          setFolderOpen(false)
        }}
      />
    </ShellContext.Provider>
  )
}
