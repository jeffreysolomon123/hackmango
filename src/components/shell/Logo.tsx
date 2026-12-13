import { MascotSvg } from './MascotSvg'

/**
 * HackMango logo. The mango icon is inline SVG whose colours follow the theme
 * (dark-brown headphones on light, soft cream on dark: --mascot-* in index.css).
 * The full logo image (public/hackmango-logo.png) has a white background, so
 * mix-blend-mode: multiply drops it on any light surface.
 */
export function Mark({ size = 32 }: { size?: number }) {
  return <MascotSvg size={size} className="mark shrink-0 select-none" />
}

/**
 * The full logo: mascot and "HackMango". The image (2172x724) has wide white
 * margins, so it is cropped to the artwork (about x 200-1990, y 150-600).
 * `height` is the height of the artwork itself.
 */
export function FullLogo({ height = 40 }: { height?: number }) {
  const k = height / 450
  return (
    <span className="relative block shrink-0 overflow-hidden" style={{ width: 1790 * k, height }} role="img" aria-label="HackMango">
      <img
        src="/hackmango-logo.png"
        alt=""
        aria-hidden
        draggable={false}
        className="absolute max-w-none select-none mix-blend-multiply"
        style={{ width: 2172 * k, height: 724 * k, left: -200 * k, top: -150 * k }}
      />
    </span>
  )
}

/** Kept for the styleguide. */
export const Wordmark = () => <FullLogo height={32} />
