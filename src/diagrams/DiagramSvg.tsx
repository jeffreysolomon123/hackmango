// Draws a laid-out Scene as SVG. The same markup is shown in the app and exported,
// so it uses attributes only (no CSS classes) and solid theme colours.

import { createElement, forwardRef, useId } from 'react'
import { describeSpec } from '../../shared/diagrams/layout'
import type { DiagramSpec, DiagramTheme } from '../../shared/diagrams/schema'
import { baseline, type Paint, type Scene, type SceneEl } from '../../shared/diagrams/scene'
import { FONT_FAMILY, MONO_FAMILY, THEMES } from '../../shared/diagrams/theme'
import { brandPath, lucideComponent } from './engine'
import type { Frame } from './frame'

type Props = {
  spec: DiagramSpec
  scene: Scene
  theme?: DiagramTheme
  frame?: Frame
  /** CSS width; the viewBox keeps proportions. Defaults to the intrinsic size. */
  width?: number | string
  className?: string
}

export const DiagramSvg = forwardRef<SVGSVGElement, Props>(function DiagramSvg({ spec, scene, theme, frame, width, className }, ref) {
  const tokens = THEMES[theme ?? spec.options.theme]
  const paint = (p: Paint | undefined) => (!p || p === 'none' ? 'none' : tokens[p])
  const f = frame ?? { x: 0, y: 0, w: scene.width, h: scene.height }
  const uid = useId().replace(/:/g, '')
  const titleId = `dg-title-${uid}`
  const descId = `dg-desc-${uid}`

  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`}
      width={width ?? f.w}
      height={width === undefined ? f.h : undefined}
      role="img"
      aria-labelledby={`${titleId} ${descId}`}
      className={className}
      fontFamily={FONT_FAMILY}
      style={{ fontVariantNumeric: 'tabular-nums', display: 'block' }}
    >
      <title id={titleId}>{spec.title}</title>
      <desc id={descId}>{describeSpec(spec)}</desc>
      <rect x={f.x} y={f.y} width={f.w} height={f.h} fill={tokens.bg} />
      {scene.els.map((el, i) => (
        <Element key={i} el={el} paint={paint} />
      ))}
    </svg>
  )
})

function Element({ el, paint }: { el: SceneEl; paint: (p: Paint | undefined) => string }) {
  switch (el.t) {
    case 'rect': {
      // Half-pixel inset keeps 1px hairlines crisp at 1x and 2x.
      const s = el.stroke && el.stroke !== 'none'
      return (
        <rect
          x={s ? el.x + 0.5 : el.x}
          y={s ? el.y + 0.5 : el.y}
          width={s ? el.w - 1 : el.w}
          height={s ? el.h - 1 : el.h}
          rx={el.r}
          fill={paint(el.fill)}
          stroke={s ? paint(el.stroke) : undefined}
          strokeWidth={s ? 1 : undefined}
          strokeDasharray={el.dash}
          data-node={el.nodeId}
        />
      )
    }
    case 'path':
      return (
        <path
          d={el.d}
          transform="translate(0.5 0.5)"
          fill={paint(el.fill)}
          stroke={paint(el.stroke)}
          strokeWidth={el.stroke === 'none' ? undefined : (el.width ?? 1)}
          strokeDasharray={el.dash}
          strokeLinecap={el.dash ? 'butt' : 'round'}
          strokeLinejoin="round"
          data-node={el.nodeId}
        />
      )
    case 'text':
      return (
        <text
          x={el.x}
          fontSize={el.size}
          fontWeight={el.weight}
          fontFamily={el.mono ? MONO_FAMILY : undefined}
          letterSpacing={el.tracking ? `${el.tracking}em` : undefined}
          textAnchor={el.anchor}
          fill={paint(el.fill)}
          data-node={el.nodeId}
        >
          {el.full && <title>{el.full}</title>}
          {el.lines.map((line, i) => (
            <tspan key={i} x={el.x} y={baseline(el.y, i, el.size, el.lineHeight)}>
              {el.upper ? line.toUpperCase() : line}
            </tspan>
          ))}
        </text>
      )
    case 'icon': {
      const color = paint(el.color)
      if (el.icon.set === 'brand') {
        const d = brandPath(el.icon.name)
        if (!d) return null
        return (
          <svg x={el.x} y={el.y} width={el.size} height={el.size} viewBox="0 0 24 24" aria-hidden="true">
            <path d={d} fill={color} />
          </svg>
        )
      }
      const icon = lucideComponent(el.icon.name)
      if (!icon) return null
      return createElement(icon, { x: el.x, y: el.y, width: el.size, height: el.size, color, strokeWidth: el.size <= 14 ? 2 : 1.75, 'aria-hidden': true })
    }
  }
}
