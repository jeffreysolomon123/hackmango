// /diagrams, Phase 1: the diagram centred on the page; the JSON spec opens in a floating editor.
// Generation from code, the inspector and refine come in Phase 2.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { Check, ChevronDown, Copy, Download, FileJson, Pencil, Workflow, X } from 'lucide-react'
import { FIXTURES, type FixtureName } from '../../../shared/diagrams/fixtures'
import type { DiagramSpec, DiagramTheme } from '../../../shared/diagrams/schema'
import { validateSpec, type SpecIssue } from '../../../shared/diagrams/validate'
import { Button, EmptyState, Page, Select, StatusDot } from '../../components/ui'
import { Segmented } from '../../components/ui/Segmented'
import { cn } from '../../lib/cn'
import { DiagramSvg } from '../../diagrams/DiagramSvg'
import { frameFor } from '../../diagrams/frame'
import { copyPng, download, fileBase, json, mermaid, pngBlob, svgString } from '../../diagrams/export'
import { useScene } from '../../diagrams/useScene'
import { blueprintApi } from '../../lib/blueprint-api'

const DRAFT_KEY = 'hackmate.diagrams.draft'
/** Which blueprint architecture was last loaded here, so a new one is loaded once, automatically. */
const SEEN_KEY = 'hackmate.diagrams.blueprintSeen'

type Choice = FixtureName | 'blueprint'
type FromBlueprint = { spec: DiagramSpec; version: string }

function store(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable */
  }
  return null
}

const FIXTURE_LABELS: Record<FixtureName, string> = {
  'pipeline-reference': 'Pipeline: push to preview',
  'pipeline-long-text': 'Pipeline: long text',
  'pipeline-dense': 'Pipeline: six steps, two loops',
  'system-web-app': 'System: booking app',
  'system-local-tool': 'System: top to bottom',
  'system-events': 'System: event fan-out',
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2)

const readDraft = () => store(DRAFT_KEY)

type Parsed = { spec: DiagramSpec | null; issues: SpecIssue[]; syntax: string | null }

function parse(text: string): Parsed {
  if (!text.trim()) return { spec: null, issues: [], syntax: null }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { spec: null, issues: [], syntax: (e as Error).message }
  }
  const r = validateSpec(raw)
  return r.ok ? { spec: r.spec, issues: [], syntax: null } : { spec: null, issues: r.issues, syntax: null }
}

type Preset = 'auto' | '16:9' | '3:2'

export default function DiagramsPage() {
  const [text, setText] = useState(() => readDraft() ?? pretty(FIXTURES['pipeline-reference']))
  const [debounced, setDebounced] = useState(text)
  const [fixture, setFixture] = useState<Choice>('pipeline-reference')
  const [blueprint, setBlueprint] = useState<FromBlueprint | null>(null)
  const [params, setParams] = useSearchParams()
  const fromBlueprint = params.get('from') === 'blueprint'
  const [zoom, setZoom] = useState<'fit' | '100'>('fit')
  const [preset, setPreset] = useState<Preset>('auto')
  const [menu, setMenu] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const editorRef = useRef<HTMLTextAreaElement>(null)

  // Opening the floating editor puts the caret in it.
  useEffect(() => {
    if (editing) editorRef.current?.focus({ preventScroll: true })
  }, [editing])

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), 150)
    try {
      localStorage.setItem(DRAFT_KEY, text)
    } catch {
      /* storage unavailable: the draft lives in memory only */
    }
    return () => clearTimeout(t)
  }, [text])

  // The open project's blueprint architecture, when one has been drafted. A new one (or
  // arriving from the Blueprint's "Open in Diagrams") loads it into the editor.
  useEffect(() => {
    let closed = false
    blueprintApi
      .get()
      .then((r) => {
        if (closed || !r.plan || r.stale) return
        const version = `${r.state?.problemKey ?? ''}@${r.state?.finishedAt ?? ''}`
        setBlueprint({ spec: r.plan.architecture, version })
        if (fromBlueprint || store(SEEN_KEY) !== version) {
          store(SEEN_KEY, version)
          setText(pretty(r.plan.architecture))
          setFixture('blueprint')
          setNotice('Loaded the architecture from your blueprint')
        }
        if (fromBlueprint) setParams({}, { replace: true })
      })
      .catch(() => {
        /* no project open, or no blueprint yet: just the examples */
      })
    return () => {
      closed = true
    }
  }, [fromBlueprint, setParams])

  const parsed = useMemo(() => parse(debounced), [debounced])
  // Keep drawing the last valid spec while the JSON is mid-edit (state adjusted during render).
  const [lastGood, setLastGood] = useState<DiagramSpec | null>(parsed.spec)
  const nextGood = parsed.spec ?? (debounced.trim() ? lastGood : null)
  if (nextGood !== lastGood) setLastGood(nextGood)
  const spec = parsed.spec ?? lastGood
  const stale = !parsed.spec && !!lastGood
  const { scene, error, pending } = useScene(spec)
  const frame = scene ? frameFor(scene, preset) : undefined

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 2400)
    return () => clearTimeout(t)
  }, [notice])

  function setTheme(theme: DiagramTheme) {
    if (!parsed.spec) return
    const next = { ...JSON.parse(text), options: { ...(JSON.parse(text).options ?? {}), theme } }
    setText(pretty(next))
  }

  async function run(label: string, fn: () => Promise<void>) {
    setMenu(false)
    try {
      await fn()
      setNotice(label)
    } catch (e) {
      setNotice(`Failed: ${(e as Error).message}`)
    }
  }

  const exportsDisabled = !scene || !spec || stale
  const name = spec ? fileBase(spec) : 'diagram'

  const issueCount = parsed.issues.length + (parsed.syntax ? 1 : 0)
  const empty = !spec && !parsed.syntax && parsed.issues.length === 0
  const status = parsed.syntax ? 'invalid JSON' : parsed.issues.length ? `${parsed.issues.length} issue${parsed.issues.length > 1 ? 's' : ''}` : spec ? 'valid' : 'empty'
  const tone = issueCount ? 'err' : spec ? 'ok' : 'neutral'

  return (
    <Page className="flex flex-col gap-6">
      {/* ---------------------------------------------------------- header: title left, controls right */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">Diagrams</h1>
          <p className="mt-1 text-sm text-fg-2">Architecture diagrams drawn from a spec.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {notice && (
            <span className="mr-1 text-xs text-fg-2" role="status">
              {notice}
            </span>
          )}
          <Select
            selectSize="sm"
            aria-label="Example"
            className="w-56"
            value={fixture}
            onChange={(e) => setFixture(e.target.value as Choice)}
            options={[
              ...(blueprint ? [{ value: 'blueprint', label: `Blueprint: ${blueprint.spec.title}` }] : []),
              ...(Object.keys(FIXTURES) as FixtureName[]).map((k) => ({ value: k, label: FIXTURE_LABELS[k] })),
            ]}
          />
          <Button size="sm" onClick={() => setText(pretty(fixture === 'blueprint' && blueprint ? blueprint.spec : FIXTURES[fixture as FixtureName]))}>
            Load
          </Button>
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <Segmented label="Zoom" value={zoom} onChange={setZoom} options={[{ value: 'fit', label: 'Fit' }, { value: '100', label: '100%' }]} />
          <Segmented
            label="Diagram theme"
            value={spec?.options.theme ?? 'light'}
            onChange={setTheme}
            options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
          />
          <div className="relative">
            <Button size="sm" variant="primary" icon={Download} iconRight={ChevronDown} disabled={exportsDisabled} onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-haspopup="menu">
              Export
            </Button>
            {menu && !exportsDisabled && (
              <ExportMenu
                onClose={() => setMenu(false)}
                header={
                  <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5 pb-2">
                    <span className="text-xs text-fg-3">Size</span>
                    <Segmented label="Export size" value={preset} onChange={setPreset} options={[{ value: 'auto', label: 'Auto' }, { value: '16:9', label: '16:9' }, { value: '3:2', label: '3:2' }]} />
                  </div>
                }
                items={[
                  { label: 'SVG', hint: 'font embedded', run: () => run('SVG downloaded', async () => download(`${name}.svg`, await svgString(svgRef.current!), 'image/svg+xml')) },
                  { label: 'PNG', hint: '2x', run: () => run('PNG downloaded', async () => download(`${name}.png`, await pngBlob(svgRef.current!, 2))) },
                  { label: 'Mermaid', hint: '.mmd', run: () => run('Mermaid downloaded', async () => download(`${name}.mmd`, mermaid(spec!))) },
                  { label: 'JSON', hint: 'spec', run: () => run('JSON downloaded', async () => download(`${name}.json`, json(spec!), 'application/json')) },
                  { label: 'Copy image', hint: 'PNG', icon: Copy, run: () => run('Image copied', () => copyPng(svgRef.current!)) },
                ]}
              />
            )}
          </div>
        </div>
      </header>

      {/* ---------------------------------------------------------- the diagram, centred */}
      <section aria-label="Diagram" className={cn('flex justify-center', zoom === '100' && 'overflow-x-auto')}>
        {empty ? (
          <div className="w-full max-w-[560px] py-10">
            <EmptyState
              icon={Workflow}
              title="No spec yet"
              description="A diagram is a small JSON spec: nodes, the links between them, and optional callouts and chips. hackmate lays it out and draws it, so text is always exact and nothing overlaps."
              action={
                <Button size="sm" icon={FileJson} onClick={() => setText(pretty(FIXTURES['pipeline-reference']))}>
                  Load an example
                </Button>
              }
            />
          </div>
        ) : error ? (
          <p className="py-10 text-sm text-err">Layout failed: {error}</p>
        ) : scene && spec ? (
          <div
            className={cn('overflow-hidden rounded-md border border-line shadow-hi transition-opacity', pending && 'opacity-70', zoom === 'fit' ? 'w-full' : 'shrink-0')}
            style={zoom === 'fit' ? { maxWidth: frame?.w } : undefined}
          >
            <DiagramSvg ref={svgRef} spec={spec} scene={scene} frame={frame} width={zoom === 'fit' ? '100%' : undefined} />
          </div>
        ) : (
          <div className="skel h-64 w-full" aria-hidden />
        )}
      </section>

      {scene && scene.warnings.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Text warnings">
          {scene.warnings.map((w, i) => (
            <li key={i} className="flex items-center gap-2 text-xs text-fg-3">
              <StatusDot tone="warn" />
              <span className="font-mono">{w.path}</span> {w.message}
            </li>
          ))}
        </ul>
      )}

      {/* ---------------------------------------------------------- floating spec editor
          Portalled to <body>: the page's reveal animation uses a transform, which would
          otherwise pin "fixed" elements to the page instead of the viewport. */}
      {createPortal(
        editing ? (
        <section
          aria-label="Spec editor"
          className="fixed right-6 bottom-6 z-30 flex h-[min(560px,calc(100vh-48px))] w-[min(420px,calc(100vw-48px))] flex-col overflow-hidden rounded-lg border border-line-strong bg-surface-1 shadow-pop transition-colors duration-[var(--dur-fast)] has-[textarea:focus]:border-fg-3"
          onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
        >
          <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line pr-2 pl-4">
            <h2 className="text-sm font-medium">Spec</h2>
            <span className="flex items-center gap-1.5 text-xs text-fg-3">
              <StatusDot tone={tone} />
              {status}
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close editor"
                className="ml-2 grid size-7 cursor-pointer place-items-center rounded-md text-fg-3 transition-colors duration-[var(--dur-fast)] hover:bg-surface-2 hover:text-fg"
              >
                <X size={16} strokeWidth={1.75} aria-hidden />
              </button>
            </span>
          </header>
          <textarea
            ref={editorRef}
            id="diagram-json"
            aria-label="Spec JSON"
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            wrap="off"
            aria-invalid={!!parsed.syntax || parsed.issues.length > 0 || undefined}
            style={{ outline: 'none' }}
            className="block min-h-0 w-full flex-1 resize-none border-0 bg-transparent px-4 py-3 font-mono text-xs leading-[18px] text-fg"
          />
          {(parsed.syntax || parsed.issues.length > 0 || stale) && (
            <div className="max-h-[35%] shrink-0 overflow-y-auto border-t border-line px-4 py-3">
              {parsed.syntax && <p className="text-xs text-err">{parsed.syntax}</p>}
              {parsed.issues.length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {parsed.issues.map((i, k) => (
                    <li key={k} className="text-xs">
                      <span className="font-mono text-fg-3">{i.path}</span> <span className="text-err">{i.message}</span>
                    </li>
                  ))}
                </ul>
              )}
              {stale && <p className="mt-2 text-xs text-fg-3">Showing the last valid version until the spec is fixed.</p>}
            </div>
          )}
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Edit spec (${status})`}
          className="fixed right-6 bottom-6 z-30 inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface-2 pr-4 pl-3.5 text-sm font-medium text-fg shadow-pop transition-colors duration-[var(--dur-fast)] hover:bg-surface-3"
        >
          <Pencil size={16} strokeWidth={1.75} aria-hidden />
          Edit spec
          {issueCount > 0 && <StatusDot tone="err" />}
        </button>
        ),
        document.body,
      )}
    </Page>
  )
}

function ExportMenu({
  items,
  header,
  onClose,
}: {
  items: { label: string; hint: string; icon?: typeof Check; run: () => void }[]
  header?: ReactNode
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    // Defer so the click that opened the menu does not close it.
    const t = setTimeout(() => document.addEventListener('mousedown', onDown))
    document.addEventListener('keydown', onKey)
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  return (
    <div ref={ref} role="menu" className="absolute top-full right-0 z-40 mt-1 w-60 rounded-md border border-line-strong bg-surface-2 p-1 shadow-pop">
      {header && <div className="mb-1 border-b border-line">{header}</div>}
      {items.map((it) => (
        <button
          key={it.label}
          role="menuitem"
          type="button"
          onClick={it.run}
          className="flex h-8 w-full cursor-pointer items-center justify-between rounded-sm px-2.5 text-sm text-fg hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none"
        >
          <span>{it.label}</span>
          <span className="font-mono text-xs text-fg-3">{it.hint}</span>
        </button>
      ))}
    </div>
  )
}
