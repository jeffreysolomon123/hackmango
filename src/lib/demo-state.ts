import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'

export type DemoState = 'loading' | 'empty' | 'ready'

/**
 * Pages use mock data, so this fakes a short first load (skeleton) and lets
 * any page be forced into a state with ?state=loading | empty | ready.
 */
export function useDemoState(loadMs = 450): DemoState {
  const [params] = useSearchParams()
  const forced = params.get('state')
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const id = setTimeout(() => setLoaded(true), loadMs)
    return () => clearTimeout(id)
  }, [loadMs])

  if (forced === 'loading' || forced === 'empty' || forced === 'ready') return forced
  return loaded ? 'ready' : 'loading'
}
