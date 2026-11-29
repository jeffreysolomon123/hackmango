// Exports (spec §9): SVG with Satoshi embedded, PNG drawn from that same SVG at 2x,
// Mermaid and JSON. The SVG string is what the canvas shows, plus the font.

import { toMermaid } from '../../shared/diagrams/mermaid'
import type { DiagramSpec } from '../../shared/diagrams/schema'
import { embedFont } from './svg-string'

let fontBase64: Promise<string> | null = null

/** The self-hosted Satoshi woff2 as base64 (fetched once). */
export function satoshiBase64() {
  fontBase64 ??= fetch('/fonts/Satoshi-Variable.woff2')
    .then((r) => {
      if (!r.ok) throw new Error(`Could not load the Satoshi font file (${r.status})`)
      return r.arrayBuffer()
    })
    .then((buf) => {
      const bytes = new Uint8Array(buf)
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(bin)
    })
  return fontBase64
}

/** Standalone SVG document for an on-screen diagram, with the font embedded. */
export async function svgString(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  // Exports use the intrinsic size, not the on-screen CSS size.
  const [, , w, h] = (clone.getAttribute('viewBox') ?? '').split(/\s+/)
  clone.setAttribute('width', w)
  clone.setAttribute('height', h)
  clone.removeAttribute('class')
  clone.removeAttribute('style')
  clone.setAttribute('style', 'font-variant-numeric: tabular-nums')
  clone.querySelectorAll('[data-node]').forEach((el) => el.removeAttribute('data-node'))
  const markup = new XMLSerializer().serializeToString(clone)
  return embedFont(markup, await satoshiBase64())
}

export async function pngBlob(svg: SVGSVGElement, scale = 2): Promise<Blob> {
  const markup = await svgString(svg)
  const [, , w, h] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number)
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function download(name: string, data: Blob | string, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function fileBase(spec: DiagramSpec) {
  return (
    spec.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'diagram'
  )
}

export async function copyPng(svg: SVGSVGElement) {
  // ClipboardItem accepts a promise, which keeps the user gesture alive while the PNG renders.
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(svg) })])
}

export function mermaid(spec: DiagramSpec) {
  return toMermaid(spec)
}

export function json(spec: DiagramSpec) {
  return JSON.stringify(spec, null, 2) + '\n'
}
