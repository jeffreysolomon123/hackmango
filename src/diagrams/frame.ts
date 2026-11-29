import type { Scene } from '../../shared/diagrams/scene'

export type Frame = { x: number; y: number; w: number; h: number }

/** A frame that pads the scene out to an aspect ratio (export size presets). */
export function frameFor(scene: Scene, preset: 'auto' | '16:9' | '3:2'): Frame {
  if (preset === 'auto') return { x: 0, y: 0, w: scene.width, h: scene.height }
  const ratio = preset === '16:9' ? 16 / 9 : 3 / 2
  let w = scene.width
  let h = scene.height
  if (w / h > ratio) h = Math.ceil(w / ratio)
  else w = Math.ceil(h * ratio)
  return { x: -Math.round((w - scene.width) / 2), y: -Math.round((h - scene.height) / 2), w, h }
}
