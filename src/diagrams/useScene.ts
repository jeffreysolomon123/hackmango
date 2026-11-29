import { useEffect, useState } from 'react'
import type { DiagramSpec } from '../../shared/diagrams/schema'
import type { Scene } from '../../shared/diagrams/scene'
import { prepareScene } from './engine'

export type SceneState = { scene: Scene | null; error: string | null; pending: boolean }

type Result = { spec: DiagramSpec; scene: Scene | null; error: string | null }

/** Lay out a spec (fonts, icons, ELK) and keep the last good scene while the next one computes. */
export function useScene(spec: DiagramSpec | null): SceneState {
  const [result, setResult] = useState<Result | null>(null)

  useEffect(() => {
    if (!spec) return
    let cancelled = false
    prepareScene(spec)
      .then((scene) => !cancelled && setResult({ spec, scene, error: null }))
      .catch((e: unknown) => !cancelled && setResult((r) => ({ spec, scene: r?.scene ?? null, error: e instanceof Error ? e.message : String(e) })))
    return () => {
      cancelled = true
    }
  }, [spec])

  if (!spec) return { scene: null, error: null, pending: false }
  return { scene: result?.scene ?? null, error: result?.spec === spec ? result.error : null, pending: result?.spec !== spec }
}
