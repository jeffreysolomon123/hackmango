// Past Home chats, kept in this browser per project folder (best effort: private
// windows or blocked storage just mean no history). The agent's session id is kept
// too, so an old chat can carry on where it left off.

import type { ChatMessage } from '../pages/chat-types'

export type SavedChat = {
  id: string
  title: string
  updatedAt: number
  agent: string
  sessionId?: string
  messages: ChatMessage[]
}

const MAX_CHATS = 40
const key = (folder: string) => `hackmango.chats:${folder}`

export function loadChats(folder: string): SavedChat[] {
  try {
    const raw = localStorage.getItem(key(folder))
    const list = raw ? (JSON.parse(raw) as SavedChat[]) : []
    return Array.isArray(list) ? list.sort((a, b) => b.updatedAt - a.updatedAt) : []
  } catch {
    return []
  }
}

/** Adds or replaces a chat; returns the new list, newest first. */
export function saveChat(folder: string, chat: SavedChat): SavedChat[] {
  const list = [chat, ...loadChats(folder).filter((c) => c.id !== chat.id)].slice(0, MAX_CHATS)
  try {
    localStorage.setItem(key(folder), JSON.stringify(list))
  } catch {
    /* storage full or blocked: keep the chat in memory only */
  }
  return list
}

export function deleteChat(folder: string, id: string): SavedChat[] {
  const list = loadChats(folder).filter((c) => c.id !== id)
  try {
    localStorage.setItem(key(folder), JSON.stringify(list))
  } catch {
    /* ignore */
  }
  return list
}

/** A chat's title: the first thing the user asked, cut to a line. */
export function titleFor(messages: ChatMessage[]) {
  const first = messages.find((m) => m.role === 'user')?.text.trim().replace(/\s+/g, ' ') ?? 'New chat'
  return first.length > 60 ? `${first.slice(0, 57)}…` : first
}

/** "Just now", "14:05", "Yesterday", "12 Dec". */
export function whenLabel(at: number, now = Date.now()) {
  const d = new Date(at)
  const today = new Date(now)
  if (now - at < 60_000) return 'Just now'
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const y = new Date(now - 86_400_000)
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
