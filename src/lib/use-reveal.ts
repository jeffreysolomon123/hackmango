// Reveals a reply word by word, as if it were streaming in. Long replies speed up,
// so nothing takes much more than two seconds. Shows everything at once when the
// viewer prefers reduced motion.

import { useEffect, useState } from 'react'

const MAX_MS = 2200
const MIN_CPS = 90 // characters per second, at the slowest

export function useReveal(text: string, active: boolean) {
  const [shown, setShown] = useState(active ? 0 : text.length)

  useEffect(() => {
    if (!active) return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const raf = requestAnimationFrame(() => setShown(text.length))
      return () => cancelAnimationFrame(raf)
    }
    const cps = Math.max(MIN_CPS, (text.length / MAX_MS) * 1000)
    let raf = 0
    let start = 0
    const tick = (t: number) => {
      if (!start) start = t
      let n = Math.min(text.length, Math.round(((t - start) / 1000) * cps))
      // End on a word boundary, so words appear whole.
      if (n < text.length) {
        const space = text.indexOf(' ', n)
        n = space === -1 ? text.length : space
      }
      setShown(n)
      if (n < text.length) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [text, active])

  const count = active ? shown : text.length
  return { text: text.slice(0, count), done: count >= text.length }
}
