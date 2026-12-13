// Light, dark or follow the system. The choice is a per-viewer preference in
// localStorage; index.html applies it before the first paint so there is no flash.

import { useEffect, useSyncExternalStore } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'
export type Theme = 'light' | 'dark'

const KEY = 'hackmango.theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

export function readChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'dark' || v === 'system' ? v : 'light'
  } catch {
    return 'light'
  }
}

const resolve = (c: ThemeChoice): Theme => (c === 'system' ? (media().matches ? 'dark' : 'light') : c)

function apply() {
  document.documentElement.dataset.theme = resolve(readChoice())
  for (const l of listeners) l()
}

export function setThemeChoice(c: ThemeChoice) {
  try {
    localStorage.setItem(KEY, c)
  } catch {
    /* storage unavailable: applies for this page only */
  }
  apply()
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** The current choice and the theme actually shown. */
export function useTheme() {
  const choice = useSyncExternalStore(subscribe, readChoice)
  const theme = useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light') as Theme)
  return { choice, theme }
}

/** Follows the OS when the choice is "system". Mount once (the app shell). */
export function useSystemThemeSync() {
  useEffect(() => {
    const m = media()
    const on = () => readChoice() === 'system' && apply()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
}
