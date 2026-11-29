/**
 * hackmate mark: the glowing logo (public/logo-mark.png, a square crop of
 * public/logo.png). Its background is black, so mix-blend-mode: screen drops
 * the black and keeps only the glyph and its glow over the dark canvas.
 */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <img
      src="/logo-mark.png"
      width={size}
      height={size}
      alt=""
      aria-hidden
      draggable={false}
      className="shrink-0 select-none mix-blend-screen"
    />
  )
}

export function Wordmark() {
  return <span className="text-lg leading-none font-bold tracking-tight">hackmate</span>
}
