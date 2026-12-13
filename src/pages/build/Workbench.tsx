// Right pane of the Build screen: the file the agent is writing, and its terminal.

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { FileCode2, Terminal as TerminalIcon } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { View, ViewFile } from './view'

const MAX_TABS = 4

export function Workbench({ view, running, project, onOpen, className }: { view: View; running: boolean; project: string; onOpen: (path: string) => void; className?: string }) {
  const file = view.active ? view.files[view.active] : null
  let tabs = view.order.slice(-MAX_TABS)
  if (view.active && !tabs.includes(view.active)) tabs = [view.active, ...tabs.slice(1)]

  return (
    <section className={cn('min-h-0 min-w-0 flex-col bg-bg/60', className)} aria-label="Workspace">
      <div className="flex h-9 shrink-0 items-stretch overflow-hidden border-b border-line" role="tablist" aria-label="Open files">
        {tabs.length === 0 && <span className="flex items-center px-3 text-xs text-fg-3">No file open</span>}
        {tabs.map((path) => {
          const f = view.files[path]
          const on = path === view.active
          return (
            <button
              key={path}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onOpen(path)}
              title={path}
              className={cn(
                'relative flex min-w-0 cursor-pointer items-center gap-2 border-r border-line px-3 font-mono text-xs transition-colors duration-[var(--dur-fast)]',
                on ? 'bg-surface-1 text-fg' : 'text-fg-3 hover:text-fg',
              )}
            >
              {on && <span className="absolute inset-x-0 top-0 h-px bg-brand" aria-hidden />}
              <span className="truncate">{path.split('/').pop()}</span>
              {f.shown < f.lines.length ? <span className="build-live size-1.5 shrink-0 rounded-full bg-brand" aria-label="being written" /> : <span className={cn('shrink-0', f.state === 'new' ? 'text-ok' : 'text-warn')}>{f.state === 'new' ? 'A' : 'M'}</span>}
            </button>
          )
        })}
      </div>

      <Editor file={file} />
      <TerminalPane view={view} running={running} project={project} />
    </section>
  )
}

/* ---------------------------------------------------------------- editor */

function Editor({ file }: { file: ViewFile | null }) {
  const box = useRef<HTMLDivElement>(null)
  const writing = !!file && file.shown < file.lines.length
  // Keep the line being typed in view.
  useLayoutEffect(() => {
    const el = box.current
    if (el && writing) el.scrollTop = el.scrollHeight
  }, [file?.shown, writing, file?.path])

  if (!file)
    return (
      <div className="grid min-h-0 flex-1 place-items-center px-6 text-center">
        <div>
          <FileCode2 size={20} strokeWidth={1.5} className="mx-auto text-fg-3" aria-hidden />
          <p className="mt-2 text-sm text-fg-3">Files open here as the agent writes them.</p>
        </div>
      </div>
    )

  const code = /\.(tsx?|jsx?|mjs|py|sql|css|scss)$/.test(file.path)
  const hash = /\.py$/.test(file.path)
  const lines = file.lines.slice(0, file.shown)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="flex h-7 shrink-0 items-center gap-2 border-b border-line px-3 font-mono text-xs text-fg-3">
        <span className="min-w-0 truncate">{file.path}</span>
        <span className="ml-auto shrink-0">{writing ? 'writing' : `${file.lines.length} lines${file.truncated ? ' shown, file is longer' : ''}`}</span>
      </p>
      <div ref={box} className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">
        {lines.map((line, n) => {
          const added = n >= file.from && n < file.to
          const last = writing && n === lines.length - 1
          return (
            <div key={n} className={cn('flex min-w-max pr-4', last && 'bg-brand-dim')}>
              <span className={cn('w-0.5 shrink-0', added && 'bg-ok/70')} aria-hidden />
              <span className="w-10 shrink-0 pr-3 text-right text-fg-3/70 select-none">{n + 1}</span>
              <span className="whitespace-pre text-fg-2">
                {code ? highlight(line, hash) : line}
                {last && <span className="build-caret" aria-hidden />}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const TOKEN =
  /(\/\/.*$|\/\*.*?\*\/|--\s.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|\b(import|from|export|const|let|function|return|async|await|if|else|for|of|new|type|interface|class|def|raise|throw|default|create|table|primary|key|not|null|true|false|None|True|False)\b|\b(\d+(?:\.\d+)?)\b/g

const COMMENT = 'text-fg-3 italic'
const TONE = [COMMENT, '', '', ''] as const
const COLOR = [undefined, 'rgb(226 176 92)', 'rgb(120 164 222)', 'var(--color-brand)'] as const

/** A light syntax tint: comments, strings, keywords and numbers. Enough to read as code. */
function highlight(line: string, hashComments: boolean): ReactNode {
  if (hashComments && line.trimStart().startsWith('#')) return <span className={COMMENT}>{line}</span>
  const out: ReactNode[] = []
  let at = 0
  for (const m of line.matchAll(TOKEN)) {
    const i = m.index
    if (i > at) out.push(line.slice(at, i))
    const g = m[1] ? 0 : m[2] ? 1 : m[3] ? 2 : 3
    out.push(
      <span key={i} className={TONE[g]} style={{ color: COLOR[g] }}>
        {m[0]}
      </span>,
    )
    at = i + m[0].length
  }
  if (at < line.length) out.push(line.slice(at))
  return out
}

/* ---------------------------------------------------------------- terminal */

function TerminalPane({ view, running, project }: { view: View; running: boolean; project: string }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [view.term.length])

  return (
    <div className="flex h-[34%] min-h-32 shrink-0 flex-col border-t border-line">
      <p className="flex h-8 shrink-0 items-center gap-2 border-b border-line px-3 text-xs text-fg-3">
        <TerminalIcon size={13} strokeWidth={1.75} aria-hidden />
        <span className="font-medium text-fg-2">Terminal</span>
        <span className="ml-auto min-w-0 truncate font-mono">~/{project}</span>
      </p>
      <div ref={box} className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-xs leading-5" aria-live="off">
        {view.term.length === 0 && <p className="text-fg-3">Commands the agent runs show up here.</p>}
        {view.term.map((l, n) =>
          l.kind === 'cmd' ? (
            <p key={n} className="mt-1 whitespace-pre text-fg first:mt-0">
              <span className="text-brand">$</span> {l.text}
            </p>
          ) : (
            <p key={n} className={cn('whitespace-pre', l.kind === 'err' ? 'text-err' : 'text-fg-3')}>
              {l.text}
            </p>
          ),
        )}
        {running && (
          <p className="mt-1 text-fg">
            <span className="text-brand">$</span> <span className="build-caret" aria-hidden />
          </p>
        )}
      </div>
    </div>
  )
}
