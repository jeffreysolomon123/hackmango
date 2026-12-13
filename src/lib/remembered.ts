// A boolean UI preference remembered per viewer in localStorage (best effort).

import { useEffect, useState } from 'react'

function read(key: string | undefined, fallback: boolean) {
  if (!key) return fallback
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

export function useRemembered(storageKey: string | undefined, initial = false) {
  const [open, setOpen] = useState(() => read(storageKey, initial))
  useEffect(() => {
    if (!storageKey) return
    try {
      localStorage.setItem(storageKey, open ? '1' : '0')
    } catch {
      /* storage unavailable */
    }
  }, [open, storageKey])
  return [open, setOpen] as const
}

