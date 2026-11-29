import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { ArrowRight, Check, Copy, Gauge, Link2 } from 'lucide-react'
import { Button, Input, Numeral, RailNode, ScoreBar, StatusPill, Tabs } from '../components/ui'
import { cn } from '../lib/cn'

/* ------------------------------------------------------------------ colour maths */

type RGB = [number, number, number]

const toRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => v + (b[i] - v) * t) as RGB

function luminance([r, g, b]: RGB) {
  const f = (v: number) => {
    v /= 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrast(a: RGB, b: RGB) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
function hue([r, g, b]: RGB) {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const d = max - Math.min(R, G, B)
  if (d === 0) return { h: 0, s: 0 }
  let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  h = (h * 60 + 360) % 360
  return { h, s: d / (1 - Math.abs(max + Math.min(R, G, B) - 1) || 1) }
}

const BG: RGB = [12, 12, 10]
const DARK_FG: RGB = [18, 18, 16]
const LIGHT_FG: RGB = [248, 248, 242]

/** Every accent token, derived from one picked colour. */
function accentTokens(hex: string) {
  const c = toRgb(hex)
  const fg = contrast(c, DARK_FG) >= contrast(c, LIGHT_FG) ? DARK_FG : LIGHT_FG
  return {
    '--color-accent': hex,
    '--color-accent-hover': toHex(mix(c, [255, 255, 255], 0.22)),
    '--color-accent-press': toHex(mix(c, [0, 0, 0], 0.1)),
    '--color-accent-fg': toHex(fg),
    '--color-accent-dim': `rgb(${c.join(' ')} / 0.12)`,
  }
}

const DEFAULT = '#e3e3e3'
const PRESETS = [
  { hex: DEFAULT, name: 'silver' },
  { hex: '#d2f24b', name: 'signal lime' },
  { hex: '#ff7a3d', name: 'pit orange' },
  { hex: '#f2b33d', name: 'stopwatch amber' },
  { hex: '#ff5f57', name: 'flag red' },
  { hex: '#4fd1a5', name: 'track mint' },
  { hex: '#3ccbd6', name: 'timing cyan' },
  { hex: '#f4f1e8', name: 'chalk' },
]

/* ------------------------------------------------------------------ component */

export function AccentLab() {
  const [hex, setHexState] = useState(DEFAULT)
  const [draft, setDraft] = useState(DEFAULT)
  const [wholeApp, setWholeApp] = useState(false)
  const [tab, setTab] = useState('ranked')
  const [copied, setCopied] = useState(false)
  const tokens = useMemo(() => accentTokens(hex), [hex])
  const setHex = (v: string) => {
    setHexState(v)
    setDraft(v)
  }
  const c = toRgb(hex)
  const onBg = contrast(c, BG)
  const onAccent = contrast(toRgb(tokens['--color-accent-fg']), c)
  const { h, s } = hue(c)
  // The banned list: no purple, indigo or blue-violet.
  const banned = s > 0.25 && h >= 225 && h <= 300

  // Optionally preview across the whole app by overriding the tokens on <html>.
  useEffect(() => {
    if (!wholeApp) return
    const root = document.documentElement
    for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v)
    return () => {
      for (const k of Object.keys(tokens)) root.style.removeProperty(k)
    }
  }, [wholeApp, tokens])

  return (
    <div className="mt-10 border-t border-line pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h3 className="text-sm font-medium">Accent lab</h3>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-fg-2">
          <input
            type="checkbox"
            checked={wholeApp}
            onChange={(e) => setWholeApp(e.target.checked)}
            className="size-3.5 accent-[var(--color-accent)]"
          />
          Preview across the whole app
        </label>
      </div>
      <p className="mt-1 max-w-[64ch] text-sm text-fg-2">
        Pick a colour to see every place the accent appears. Hover, press, text-on-accent and the focus glow are derived
        from it automatically.
      </p>

      {/* picker */}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <label className="relative block size-10 cursor-pointer overflow-hidden rounded-sm border border-line-strong">
          <span className="block size-full" style={{ background: hex }} />
          <input
            type="color"
            value={hex}
            onChange={(e) => setHex(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Pick accent colour"
          />
        </label>
        <div className="w-32">
          <Input
            inputSize="sm"
            mono
            aria-label="Accent hex"
            value={draft}
            invalid={!/^#[0-9a-f]{6}$/i.test(draft)}
            onChange={(e) => {
              const v = e.target.value.trim()
              setDraft(v)
              if (/^#[0-9a-f]{6}$/i.test(v)) setHex(v.toLowerCase())
            }}
            onBlur={() => setDraft(hex)}
          />
        </div>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? Check : Copy}
          onClick={() => {
            navigator.clipboard?.writeText(hex).catch(() => {})
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? 'Copied' : 'Copy hex'}
        </Button>
        <span className="h-5 w-px bg-line" aria-hidden />
        <ul className="flex flex-wrap gap-2" aria-label="Presets">
          {PRESETS.map((p) => (
            <li key={p.hex}>
              <button
                type="button"
                title={p.name}
                aria-label={p.name}
                aria-pressed={p.hex === hex}
                onClick={() => setHex(p.hex)}
                className={cn(
                  'block size-6 cursor-pointer rounded-sm border transition-colors duration-[var(--dur-fast)]',
                  p.hex === hex ? 'border-fg' : 'border-line-strong hover:border-fg-3',
                )}
                style={{ background: p.hex }}
              />
            </li>
          ))}
        </ul>
        {hex !== DEFAULT && (
          <Button size="sm" variant="ghost" onClick={() => setHex(DEFAULT)}>
            Reset
          </Button>
        )}
      </div>

      {/* checks */}
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-xs">
        <li className={onBg >= 4.5 ? 'text-fg-3' : 'text-err'}>
          accent on canvas <span className="font-bold">{onBg.toFixed(1)}:1</span>
          {onBg < 4.5 && ' · too dark to read as text'}
        </li>
        <li className={onAccent >= 4.5 ? 'text-fg-3' : 'text-err'}>
          button text on accent <span className="font-bold">{onAccent.toFixed(1)}:1</span>
        </li>
        {banned && <li className="text-warn">purple / blue-violet is on the never list</li>}
      </ul>

      {/* preview: tokens are overridden on this wrapper only */}
      <div
        className="mt-5 grid grid-cols-1 gap-x-8 gap-y-6 rounded-md border border-line bg-surface-1 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
        style={tokens as CSSProperties}
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" iconRight={ArrowRight}>
              Lock in strategy
            </Button>
            <Button variant="primary" force="hover">
              Hover
            </Button>
            <Button variant="primary" force="active">
              Pressed
            </Button>
            <Button force="focus">Focused</Button>
          </div>
          <Input icon={Link2} force="focus" defaultValue="https://example-hackathon.dev/rules" aria-label="Focused input" />
          <Tabs
            label="Preview tabs"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'ranked', label: 'Ranked', count: 6 },
              { id: 'shortlist', label: 'Shortlist', count: 2 },
            ]}
          />
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex h-8 items-center gap-2 rounded-sm bg-surface-3 pr-3 pl-2 text-sm font-medium">
              <Gauge size={16} strokeWidth={1.75} className="text-accent" /> Overview
            </span>
            <span className="flex items-center gap-2 text-sm text-fg-2">
              <RailNode status="current" /> Strategist
            </span>
            <StatusPill tone="accent">in progress</StatusPill>
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-xs text-fg-3">projected score</p>
            <p className="mt-1">
              <Numeral value={7.4} decimals={1} accent />
              <span className="text-lg font-bold text-fg-3"> /10</span>
            </p>
          </div>
          <ScoreBar label="Overall" hint="key score" value={7.6} size="lg" emphasis />
          <div className="relative h-8">
            <div className="absolute inset-x-0 top-4 h-px bg-line-strong" />
            <div className="absolute top-[15px] left-0 h-0.5 w-[35%] bg-fg-3" />
            <span className="absolute inset-y-0 left-[35%] w-px bg-accent" />
            <span className="absolute top-0 left-[35%] ml-2 text-xs font-bold text-accent">now</span>
          </div>
        </div>
      </div>
    </div>
  )
}
