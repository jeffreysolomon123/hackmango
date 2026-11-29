// Pure string helpers for SVG exports (no DOM), so they are unit-tested in node.

import { FONT_FAMILY } from '../../shared/diagrams/theme'

/** Satoshi @font-face as a data URI, ready to put in an SVG <style>. */
export function fontFaceCss(base64: string) {
  return (
    `@font-face{font-family:'Satoshi';src:url(data:font/woff2;base64,${base64}) format('woff2');` +
    `font-weight:300 900;font-style:normal;font-display:block}`
  )
}

/**
 * Put the font inside the SVG so it renders with Satoshi wherever it is opened
 * (browsers, Figma, docs) instead of falling back to a system font.
 */
export function embedFont(svg: string, base64: string) {
  const open = /<svg\b[^>]*>/.exec(svg)
  if (!open) throw new Error('Not an SVG document')
  const style = `<defs><style>${fontFaceCss(base64)}svg{font-family:${FONT_FAMILY}}</style></defs>`
  const at = open.index + open[0].length
  const head = svg.startsWith('<?xml') ? '' : '<?xml version="1.0" encoding="UTF-8"?>\n'
  return head + svg.slice(0, at) + style + svg.slice(at)
}
