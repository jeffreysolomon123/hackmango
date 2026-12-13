import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import {
  ChevronDown,
  FolderOpen,
  House,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../../lib/cn'
import { STATUS_LABEL } from '../../mock/pipeline'
import { Kbd, RailNode, StatusDot, Tooltip } from '../ui'
import { Mark } from './Logo'
import { AGENT_NAMES, agentForModel, agentFromServer, useShell } from './shell-context'

/*
 * A white column with a hairline on the right. Geometry: 12px sidebar padding
 * + 8px item padding + half of the 24px icon column = 32px, the centre of the
 * 64px collapsed sidebar, so icons never move while it animates.
 *
 * Collapse animation: the width eases, and every label stays mounted and
 * fades/slides out, so nothing pops or reflows mid-animation.
 */

const EASE = 'duration-[260ms] ease-[cubic-bezier(0.2,0.8,0.2,1)]'

/** Size of the mango icon. With the header padding it sits centred in the collapsed sidebar. */
const LOGO_H = 28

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
  'relative flex h-10 w-full items-center gap-3 rounded-md pr-2 pl-2 text-base font-bold transition-colors duration-[var(--dur-fast)]'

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
            cn(itemBase, isActive ? 'bg-accent-dim text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')
          }
        >
          {({ isActive }) => (
            <>
              <span className="grid w-6 shrink-0 place-items-center">
                <Icon size={18} strokeWidth={2} className={isActive ? 'text-accent' : 'text-fg-3'} aria-hidden />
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
          className="label group mb-1 flex h-7 cursor-pointer items-center gap-1 rounded-md pl-2 pr-2 transition-colors duration-[var(--dur-fast)] hover:text-fg-2"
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
        <ul className="flex flex-col gap-0.5">{children}</ul>
      </Collapsible>
    </div>
  )
}

function PipelineItems() {
  const { progress, setCollapsed } = useShell()
  return (
    <>
      {progress.stages.map((stage) => (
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
              // The deck editor needs the room: opening Deck from here tucks the sidebar away.
              onClick={stage.id === 'demo-deck' ? () => setCollapsed(true) : undefined}
              aria-label={`${stage.label}, ${STATUS_LABEL[stage.status]}`}
              className={({ isActive }) =>
                cn(
                  itemBase,
                  isActive
                    ? 'bg-accent-dim text-fg'
                    : stage.status === 'locked'
                      ? 'font-semibold text-fg-3 hover:bg-surface-2 hover:text-fg-2'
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
        className="grid size-8 cursor-pointer place-items-center rounded-sm text-fg-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-3 hover:text-fg"
      >
        <Icon size={18} strokeWidth={2} aria-hidden />
      </button>
    </Tooltip>
  )
}

/** The open project folder: the whole row opens another (Ctrl+O). */
function FolderItem() {
  const { collapsed, folder, openFolderModal } = useShell()
  const name = folder?.name ?? 'No project open'
  return (
    <SideTooltip content={folder ? <span className="font-mono">{folder.path}</span> : 'Open folder'}>
      <Tooltip
        content={
          <span className="flex items-center gap-2">
            Open another folder <Kbd>Ctrl+O</Kbd>
          </span>
        }
        placement="top"
        enabled={!collapsed}
        className="flex w-full"
      >
        <button
          type="button"
          onClick={openFolderModal}
          aria-label={`Open folder (current: ${name})`}
          className={cn(itemBase, 'cursor-pointer text-fg-2 hover:bg-surface-2 hover:text-fg')}
        >
          <span className="grid w-6 shrink-0 place-items-center">
            <FolderOpen size={18} strokeWidth={2} className="text-fg-3" aria-hidden />
          </span>
          <Label className={cn('text-sm font-bold', !folder && 'text-fg-3')}>{name}</Label>
        </button>
      </Tooltip>
    </SideTooltip>
  )
}

export function Sidebar() {
  const { collapsed, setCollapsed, model, agentStatus: chatStatus, agent } = useShell()
  const agentName = agent?.mock ? 'Mock agent' : agent ? AGENT_NAMES[agentFromServer(agent.name)] : AGENT_NAMES[agentForModel(model)]
  // The Finder's own status check wins when we have it; otherwise Chat's connection check.
  const agentStatus: keyof typeof STATUS_TONE = agent
    ? agent.installed && agent.loggedIn !== false
      ? 'connected'
      : 'offline'
    : chatStatus
  const statusText = agent && !agent.installed ? 'not installed' : agent?.loggedIn === false ? 'logged out' : agentStatus

  return (
    <aside
      className={cn('relative flex h-full shrink-0 flex-col overflow-hidden border-r border-line bg-surface-1 transition-[width]', EASE)}
      style={{ width: collapsed ? 'var(--sidebar-w-collapsed)' : 'var(--sidebar-w)' }}
    >
      {/* The right edge: hover shows a mango line; a click opens (or closes) the sidebar. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        title={collapsed ? 'Open sidebar' : 'Close sidebar'}
        onClick={() => setCollapsed(!collapsed)}
        className={cn(
          'group/edge absolute inset-y-0 right-0 z-10 w-2',
          collapsed ? 'cursor-e-resize' : 'cursor-w-resize',
        )}
      >
        <span className="absolute inset-y-0 right-0 w-0.5 bg-accent opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover/edge:opacity-100" />
      </button>

      {/* header: the full logo. Collapsing wipes the wordmark away from the right, leaving the mango. */}
      <div className="relative flex h-16 shrink-0 items-center px-3">
        <Tooltip content={<span className="flex items-center gap-2">Expand sidebar <Kbd>[</Kbd></span>} placement="right" enabled={collapsed} className="shrink-0">
          <button
            type="button"
            onClick={() => collapsed && setCollapsed(false)}
            tabIndex={collapsed ? 0 : -1}
            aria-label={collapsed ? 'Expand sidebar' : 'HackMango'}
            className={cn('group/logo relative flex h-10 items-center rounded-md pl-1', collapsed ? 'cursor-pointer' : 'cursor-default')}
          >
            {/* Collapsed: hovering the mango swaps it for the "open sidebar" icon. */}
            <span
              aria-hidden
              className={cn(
                'pointer-events-none absolute top-1/2 left-1 grid -translate-y-1/2 place-items-center rounded-sm text-fg-2 opacity-0 transition-opacity duration-[var(--dur-fast)]',
                collapsed && 'group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100',
              )}
              style={{ width: LOGO_H, height: LOGO_H }}
            >
              <PanelLeftOpen size={20} strokeWidth={2} />
            </span>
            <span
              className={cn('flex items-center gap-2.5 transition-[clip-path]', EASE)}
              // Collapsed: only the mango is left; the name is wiped away from the right.
              style={{ clipPath: collapsed ? `inset(0 calc(100% - ${LOGO_H}px) 0 0)` : 'inset(0 0 0 0)' }}
            >
              <span className={cn('transition-opacity duration-[var(--dur-fast)]', collapsed && 'group-hover/logo:opacity-0 group-focus-visible/logo:opacity-0')}>
                <Mark size={LOGO_H} />
              </span>
              <span className="text-base leading-none font-extrabold tracking-tight whitespace-nowrap text-fg">HackMango</span>
            </span>
          </button>
        </Tooltip>
        <div
          className={cn('absolute right-3 transition-opacity', EASE, collapsed ? 'pointer-events-none opacity-0' : 'opacity-100')}
          aria-hidden={collapsed || undefined}
        >
          <IconButton icon={PanelLeftClose} label="Collapse sidebar" kbd="[" onClick={() => setCollapsed(true)} />
        </div>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-6 overflow-x-hidden overflow-y-auto px-3 pt-2 pb-4" aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          <NavItem to="/" end label="Home" icon={House} />
        </ul>
        <Group title="Pipeline">
          <PipelineItems />
        </Group>
      </nav>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-line px-3 pt-3 pb-4">
        <FolderItem />
        <ul>
          <NavItem to="/settings" label="Settings" icon={Settings} />
        </ul>
        <SideTooltip content={`${agentName} · ${statusText}`}>
          <div className="flex h-9 w-full items-center gap-3 pl-2" role="status" aria-label={`${agentName} ${agentStatus}`}>
            <span className="grid w-6 shrink-0 place-items-center">
              <StatusDot tone={STATUS_TONE[agentStatus]} />
            </span>
            <Label className="flex items-baseline gap-1.5">
              <span className="text-sm font-bold text-fg-2">{agentName}</span>
              <span className="text-xs text-fg-3">{statusText}</span>
            </Label>
          </div>
        </SideTooltip>
      </div>
    </aside>
  )
}
