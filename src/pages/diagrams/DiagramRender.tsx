// Bare render target for the visual review script (scripts/render-diagram-fixtures.ts):
// /diagrams/render?fixture=<name>&theme=light|dark draws one fixture at its intrinsic
// size and exposes the real export functions on window.__diagram.

import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'
import { FIXTURES, type FixtureName } from '../../../shared/diagrams/fixtures'
import { DiagramSpec, type DiagramTheme } from '../../../shared/diagrams/schema'
import { THEMES } from '../../../shared/diagrams/theme'
import { DiagramSvg } from '../../diagrams/DiagramSvg'
import { pngBlob, svgString } from '../../diagrams/export'
import { useScene } from '../../diagrams/useScene'

declare global {
  interface Window {
    __diagram?: { ready: boolean; error?: string; warnings?: unknown[]; width?: number; height?: number; png?: () => Promise<string>; svg?: () => Promise<string> }
  }
}

export default function DiagramRender() {
  const [params] = useSearchParams()
  const name = params.get('fixture') as FixtureName
  const themeParam = params.get('theme') as DiagramTheme | null
  const spec = useMemo(() => {
    const raw = FIXTURES[name]
    if (!raw) return null
    const parsed = DiagramSpec.parse(raw)
    return themeParam ? { ...parsed, options: { ...parsed.options, theme: themeParam } } : parsed
  }, [name, themeParam])
  const { scene, error } = useScene(spec)
  const ref = useRef<SVGSVGElement>(null)

  useEffect(() => {
    if (error || !spec) window.__diagram = { ready: true, error: error ?? `unknown fixture "${name}"` }
    else if (scene && ref.current) {
      const svg = ref.current
      window.__diagram = {
        ready: true,
        warnings: scene.warnings,
        width: scene.width,
        height: scene.height,
        svg: () => svgString(svg),
        png: async () => {
          const blob = await pngBlob(svg, 2)
          return await new Promise<string>((resolve) => {
            const r = new FileReader()
            r.onload = () => resolve(String(r.result))
            r.readAsDataURL(blob)
          })
        },
      }
    }
  }, [scene, error, spec, name])

  if (!spec || !scene) return null
  return (
    <div style={{ background: THEMES[spec.options.theme].bg, display: 'inline-block' }}>
      <DiagramSvg ref={ref} spec={spec} scene={scene} />
    </div>
  )
}
