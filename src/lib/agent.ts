// Client for the existing local bridge (server/index.ts). Same endpoints the
// classic app uses: /api/connect, /api/chat, /api/pick-folder, /api/check-folder.

import type { Access, AgentId } from '../components/shell/shell-context'

export type { Access }

export const ACCESS_LEVELS: { id: Access; label: string; hint: string }[] = [
  { id: 'read', label: 'Read only', hint: 'Can read files, not change them.' },
  { id: 'edit', label: 'Edit files', hint: 'Can create and edit files, not run commands.' },
  { id: 'full', label: 'Full access', hint: 'Edits files and runs commands without asking.' },
]

/** Top-bar model ids → Claude Code model ids. Codex and Antigravity use their own default. */
const CLAUDE_MODEL: Record<string, string> = {
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
  haiku: 'claude-haiku-5-5',
}

async function post<T>(url: string, body: unknown = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('The local bridge is not running. Start it with npm run dev.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status}). Is the bridge running?`)
  return data as T
}

export const connectAgent = (agent: AgentId) => post<{ ok: true; version: string }>('/api/connect', { agent })

export const pickFolder = () => post<{ path: string }>('/api/pick-folder')

export const checkFolder = (path: string) => post<{ path: string }>('/api/check-folder', { path })

export type ChatReply = { reply: string; sessionId?: string; blocked?: string[] }

export function sendChat(args: {
  agent: AgentId
  model: string
  message: string
  folder: string
  access: Access
  sessionId?: string
}) {
  return post<ChatReply>('/api/chat', {
    agent: args.agent,
    message: args.message,
    folder: args.folder,
    access: args.access,
    sessionId: args.sessionId,
    model: args.agent === 'claude' ? CLAUDE_MODEL[args.model] : undefined,
  })
}

/** Turns a picked path into the folder shape the shell uses. */
export function folderFromPath(path: string) {
  return {
    name: path.split(/[\\/]/).filter(Boolean).pop() ?? path,
    path,
    branch: '—',
    opened: 'just now',
  }
}
