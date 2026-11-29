import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import {
  ChevronDown,
  FolderGit2,
  FolderOpen,
  Gauge,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  SquarePen,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../../lib/cn'
import { livePipeline, STATUS_LABEL } from '../../mock/pipeline'
import { Kbd, RailNode, StatusDot, Tooltip } from '../ui'
import { Mark } from './Logo'
import { AGENT_NAMES, agentForModel, useShell } from './shell-context'

/*
 * The sidebar sits flush on the canvas with no border; the content panel
 * next to it carries the edge. Geometry: 8px sidebar padding + 8px item
 * padding + half of the 24px icon column = 28px, the centre of the 56px
 * collapsed sidebar, so icons never move while it animates.
 *
 * Collapse animation: the width eases, and every label stays mounted and
 * fades/slides out, so nothing pops or reflows mid-animation.
 */

const EASE = 'duration-[260ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]'

/** Text that fades and slides out when the sidebar collapses. */
function Label({ children, className }: { children: ReactNode; className?: string }) {
  const { collapsed } = useShell()
  return (
    <span
      aria-hidden={collapsed || undefined}
      className={cn(
        'min-w-0 truncate whitespace-nowrap transition-[opacity,translate]',
        EASE,
        collapsed ? 'pointer-events-none -translate-x-1 opacity-0' : 'translate-x-0 opacity-100',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Collapses its content's height smoothly (grid-rows 1fr → 0fr). */
function Collapsible({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={cn('grid transition-[grid-template-rows,opacity]', EASE, open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

const itemBase =
  'relative flex h-8 w-full items-center gap-2 rounded-md pr-2 pl-2 text-base font-medium transition-colors duration-[var(--dur-fast)]'

function SideTooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  const { collapsed } = useShell()
  return (
    <Tooltip content={content} placement="right" enabled={collapsed} className="flex w-full">
      {children}
    </Tooltip>
  )
}

function NavItem({ to, label, icon: Icon, end }: { to: string; label: string; icon: LucideIcon; end?: boolean }) {
  return (
    <li>
      <SideTooltip content={label}>
        <NavLink
          to={to}
          end={end}
          aria-label={label}
          className={({ isActive }) =>
            cn(itemBase, isActive ? 'bg-surface-3 text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')
          }
        >
          {({ isActive }) => (
            <>
              <span className="grid w-6 shrink-0 place-items-center">
                <Icon size={16} strokeWidth={1.75} className={isActive ? 'text-fg' : 'text-fg-3'} aria-hidden />
              </span>
              <Label>{label}</Label>
            </>
          )}
        </NavLink>
      </SideTooltip>
    </li>
  )
}

/** A titled group whose title toggles it open and closed, like "Pipeline ▾". */
function Group({ title, children }: { title: string; children: ReactNode }) {
  const { collapsed } = useShell()
  const [open, setOpen] = useState(true)
  return (
    <div>
      <Collapsible open={!collapsed}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          tabIndex={collapsed ? -1 : 0}
          className="group mb-1 flex h-7 cursor-pointer items-center gap-1 rounded-md pl-2 pr-2 text-sm text-fg-3 transition-colors duration-[var(--dur-fast)] hover:text-fg-2"
        >
          {title}
          <ChevronDown
            size={12}
            strokeWidth={2}
            className={cn('transition-transform', EASE, open ? 'rotate-0' : '-rotate-90')}
            aria-hidden
          />
        </button>
      </Collapsible>
      {/* when the sidebar is collapsed, groups stay open so every icon is reachable */}
      <Collapsible open={open || collapsed}>
        <ul>{children}</ul>
      </Collapsible>
    </div>
  )
}

function PipelineItems() {
  const { selected, hackathonConfirmed } = useShell()
  return (
    <>
      {livePipeline(!!selected, hackathonConfirmed).map((stage) => (
        <li key={stage.id}>
          <SideTooltip
            content={
              <span>
                {stage.label} <span className="text-fg-3">· {STATUS_LABEL[stage.status]}</span>
              </span>
            }
          >
            <NavLink
              to={stage.path}
              aria-label={`${stage.label}, ${STATUS_LABEL[stage.status]}`}
              className={({ isActive }) =>
                cn(
                  itemBase,
                  isActive
                    ? 'bg-surface-3 text-fg'
                    : stage.status === 'locked'
                      ? 'text-fg-3 hover:bg-surface-2 hover:text-fg-2'
                      : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                )
              }
            >
              <span className="grid w-6 shrink-0 place-items-center">
                <RailNode status={stage.status} />
              </span>
              <Label>{stage.label}</Label>
            </NavLink>
          </SideTooltip>
        </li>
      ))}
    </>
  )
}

const STATUS_TONE = { connected: 'ok', checking: 'neutral', offline: 'err' } as const

function IconButton({
  icon: Icon,
  label,
  onClick,
  kbd,
}: {
  icon: LucideIcon
  label: string
  onClick?: () => void
  kbd?: string
}) {
  return (
    <Tooltip
      content={
        <span className="flex items-center gap-2">
          {label}
          {kbd && <Kbd>{kbd}</Kbd>}
        </span>
      }
      placement="bottom"
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className="grid size-7 cursor-pointer place-items-center rounded-md text-fg-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 hover:text-fg"
      >
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </button>
    </Tooltip>
  )
}

/** The open project folder: its name as text, plus a small button to open another. */
function FolderItem() {
  const { collapsed, folder, openFolderModal } = useShell()
  const name = folder?.name ?? 'No project open'
  return (
    <SideTooltip content={folder ? <span className="font-mono">{folder.path}</span> : 'Open folder'}>
      <div className="flex h-8 w-full items-center gap-2 rounded-md pr-1 pl-2">
        <button
          type="button"
          onClick={openFolderModal}
          tabIndex={collapsed ? 0 : -1}
          aria-label={collapsed ? `Open folder (current: ${name})` : undefined}
          aria-hidden={collapsed ? undefined : true}
          className={cn('grid w-6 shrink-0 place-items-center', collapsed ? 'cursor-pointer' : 'cursor-default')}
        >
          <FolderGit2 size={16} strokeWidth={1.75} className="text-fg-3" aria-hidden />
        </button>
        <Label className={cn('flex-1 text-base font-medium', folder ? 'text-fg-2' : 'text-fg-3')}>
          <span title={folder?.path}>{name}</span>
        </Label>
        <div
          className={cn('shrink-0 transition-opacity', EASE, collapsed ? 'pointer-events-none opacity-0' : 'opacity-100')}
          aria-hidden={collapsed || undefined}
        >
          <IconButton icon={FolderOpen} label="Open folder" kbd="Ctrl+O" onClick={openFolderModal} />
        </div>
      </div>
    </SideTooltip>
  )
}

export function Sidebar({ onNewChat }: { onNewChat: () => void }) {
  const { collapsed, setCollapsed, model, agentStatus: chatStatus, agent } = useShell()
  const agentName = agent?.mock ? 'Mock agent' : AGENT_NAMES[agentForModel(model)]
  // The Finder's own status check wins when we have it; otherwise Chat's connection check.
  const agentStatus: keyof typeof STATUS_TONE = agent
    ? agent.installed && agent.loggedIn !== false
      ? 'connected'
      : 'offline'
    : chatStatus
  const statusText = agent && !agent.installed ? 'not installed' : agent?.loggedIn === false ? 'logged out' : agentStatus

  return (
    <aside
      className={cn('flex h-full shrink-0 flex-col overflow-hidden transition-[width]', EASE)}
      style={{ width: collapsed ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)' }}
    >
      {/* header: mark + name, actions on the right */}
      <div className="flex h-14 shrink-0 items-center px-2">
        <Tooltip content={collapsed ? <span className="flex items-center gap-2">Expand sidebar <Kbd>[</Kbd></span> : 'hackmate'} placement="right" enabled={collapsed}>
          <button
            type="button"
            onClick={() => collapsed && setCollapsed(false)}
            tabIndex={collapsed ? 0 : -1}
            aria-label={collapsed ? 'Expand sidebar' : 'hackmate'}
            className={cn('group flex h-8 items-center gap-2 rounded-md pl-2', collapsed ? 'cursor-pointer hover:bg-surface-2' : 'cursor-default')}
          >
            <span className="relative grid w-6 shrink-0 place-items-center">
              <span className={cn('transition-opacity duration-[var(--dur-fast)]', collapsed && 'group-hover:opacity-0')}>
                <Mark />
              </span>
              {collapsed && (
                <PanelLeftOpen
                  size={16}
                  strokeWidth={1.75}
                  className="absolute text-fg opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100"
                  aria-hidden
                />
              )}
            </span>
            <Label className="text-lg leading-none font-bold tracking-tight text-fg">hackmate</Label>
          </button>
        </Tooltip>
        <div
          className={cn(
            'ml-auto flex items-center gap-0.5 transition-opacity',
            EASE,
            collapsed ? 'pointer-events-none opacity-0' : 'opacity-100',
          )}
          aria-hidden={collapsed || undefined}
        >
          <IconButton icon={SquarePen} label="New chat" onClick={onNewChat} />
          <IconButton icon={PanelLeftClose} label="Collapse sidebar" kbd="[" onClick={() => setCollapsed(true)} />
        </div>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-5 overflow-x-hidden overflow-y-auto px-2 pt-1 pb-4" aria-label="Main">
        <ul>
          <NavItem to="/" end label="Overview" icon={Gauge} />
          <NavItem to="/chat" label="Chat" icon={MessageSquare} />
          <NavItem to="/diagrams" label="Diagrams" icon={Workflow} />
        </ul>
        <Group title="Pipeline">
          <PipelineItems />
        </Group>
      </nav>

      <div className="flex shrink-0 flex-col gap-0.5 px-2 pb-3">
        <FolderItem />
        <ul>
          <NavItem to="/settings" label="Settings" icon={Settings2} />
        </ul>
        <SideTooltip content={`${agentName} · ${statusText}`}>
          <div className="flex h-8 w-full items-center gap-2 pl-2" role="status" aria-label={`${agentName} ${agentStatus}`}>
            <span className="grid w-6 shrink-0 place-items-center">
              <StatusDot tone={STATUS_TONE[agentStatus]} />
            </span>
            <Label className="flex items-baseline gap-1.5">
              <span className="text-sm font-medium text-fg-2">{agentName}</span>
              <span className="text-xs text-fg-3">{statusText}</span>
            </Label>
          </div>
        </SideTooltip>
      </div>
    </aside>
  )
}
