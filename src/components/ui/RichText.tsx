// Light markdown for agent replies: headings, bullet and numbered lists (mango
// markers), quotes, tables, rules, fenced code, and inline code, bold, italics and
// links. Anything else stays plain text with its line breaks. Tolerates text cut
// off mid-way (an unclosed code fence renders as code), so it works while a reply
// is still being revealed.

import { Fragment, useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from './Button'

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="overflow-hidden rounded-md border border-line bg-bg">
      <div className="flex h-8 items-center justify-between border-b border-line pr-1 pl-3">
        <span className="font-mono text-xs text-fg-3">{lang || 'text'}</span>
        <Button
          size="sm"
          variant="ghost"
          icon={copied ? Check : Copy}
          onClick={() => {
            navigator.clipboard?.writeText(code).catch(() => {})
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <pre className="overflow-x-auto px-3 py-3 text-xs leading-5 text-fg">
        <code>{code}</code>
      </pre>
    </div>
  )
}

/** Inline `code`, **bold**, *italics* and [links](https://…) inside prose. */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|(?<![*\w])\*[^*\n]+\*(?!\*))/g).map((part, i) => {
    if (part.length > 1 && part.startsWith('`') && part.endsWith('`'))
      return (
        <code key={i} className="rounded-sm bg-surface-3 px-1 py-px font-mono text-[0.85em] text-fg">
          {part.slice(1, -1)}
        </code>
      )
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**'))
      return (
        <strong key={i} className="font-bold text-fg">
          {part.slice(2, -2)}
        </strong>
      )
    const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part)
    if (link)
      return (
        <a key={i} href={link[2]} target="_blank" rel="noreferrer noopener" className="font-semibold text-fg underline decoration-accent decoration-2 underline-offset-2 hover:decoration-fg">
          {link[1]}
        </a>
      )
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>
    return <Fragment key={i}>{part}</Fragment>
  })
}

type Block =
  | { kind: 'p'; text: string }
  | { kind: 'h'; level: number; text: string }
  | { kind: 'ul' | 'ol'; items: string[]; start: number }
  | { kind: 'quote'; text: string }
  | { kind: 'hr' }
  | { kind: 'code'; lang: string; code: string }
  | { kind: 'table'; head: string[]; rows: string[][] }

const UL = /^\s*[-*•]\s+(.*)$/
const OL = /^\s*(\d+)[.)]\s+(.*)$/
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

function parse(text: string): Block[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const out: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push({ kind: 'p', text: para.join('\n') })
    para = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = /^\s*```(\w*)\s*$/.exec(line)
    if (fence) {
      flush()
      const code: string[] = []
      while (++i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i])
      out.push({ kind: 'code', lang: fence[1], code: code.join('\n') })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line)
    if (h) {
      flush()
      out.push({ kind: 'h', level: h[1].length, text: h[2].replace(/\s*#+\s*$/, '') })
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush()
      out.push({ kind: 'hr' })
      continue
    }
    if (line.trim().startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush()
      const head = cells(line)
      const rows: string[][] = []
      i += 1
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) rows.push(cells(lines[++i]))
      out.push({ kind: 'table', head, rows })
      continue
    }
    if (/^\s*>/.test(line)) {
      flush()
      const q = [line.replace(/^\s*>\s?/, '')]
      while (i + 1 < lines.length && /^\s*>/.test(lines[i + 1])) q.push(lines[++i].replace(/^\s*>\s?/, ''))
      out.push({ kind: 'quote', text: q.join('\n') })
      continue
    }
    const ul = UL.exec(line)
    const ol = OL.exec(line)
    if (ul || ol) {
      flush()
      const kind = ul ? 'ul' : 'ol'
      const re = ul ? UL : OL
      const items = [ul ? ul[1] : ol![2]]
      // Further items, and indented lines that continue the last item.
      while (i + 1 < lines.length) {
        const next = lines[i + 1]
        const m = re.exec(next)
        if (m) items.push(ul ? m[1] : m[2])
        else if (/^\s{2,}\S/.test(next) && !UL.test(next) && !OL.test(next)) items[items.length - 1] += '\n' + next.trim()
        else break
        i++
      }
      out.push({ kind, items, start: ol ? Number(ol[1]) : 1 })
      continue
    }
    para.push(line)
  }
  flush()
  return out
}

function renderBlock(b: Block, key: number): ReactNode {
  switch (b.kind) {
    case 'h':
      return b.level <= 2 ? (
        <h3 key={key} className="mt-2 text-base font-bold tracking-tight text-fg first:mt-0">
          {inline(b.text)}
        </h3>
      ) : (
        <h4 key={key} className="mt-1 text-sm font-bold text-fg first:mt-0">
          {inline(b.text)}
        </h4>
      )
    case 'ul':
      return (
        <ul key={key} className="flex flex-col gap-1.5">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              <span className="min-w-0 whitespace-pre-wrap">{inline(it)}</span>
            </li>
          ))}
        </ul>
      )
    case 'ol':
      return (
        <ol key={key} className="flex flex-col gap-2">
          {b.items.map((it, i) => (
            <li key={i} className="flex gap-3">
              <span className="mt-[0.2em] grid size-5 shrink-0 place-items-center rounded-full bg-accent-dim text-[11px] leading-none font-bold text-fg" aria-hidden>
                {b.start + i}
              </span>
              <span className="min-w-0 whitespace-pre-wrap">{inline(it)}</span>
            </li>
          ))}
        </ol>
      )
    case 'quote':
      return (
        <blockquote key={key} className="border-l-2 border-accent pl-3 whitespace-pre-wrap text-fg-2">
          {inline(b.text)}
        </blockquote>
      )
    case 'hr':
      return <hr key={key} className="border-line" />
    case 'code':
      return <CodeBlock key={key} lang={b.lang} code={b.code} />
    case 'table':
      return (
        <div key={key} className="overflow-x-auto rounded-md border border-line">
          <table className="w-full text-left text-[0.9em]">
            <thead className="bg-surface-2">
              <tr>
                {b.head.map((c, i) => (
                  <th key={i} className="px-3 py-2 font-bold">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i} className="border-t border-line">
                  {r.map((c, j) => (
                    <td key={j} className="px-3 py-2 align-top text-fg-2">
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    default:
      return (
        <p key={key} className="whitespace-pre-wrap">
          {inline(b.text)}
        </p>
      )
  }
}

export function RichText({ text }: { text: string }) {
  return <div className="flex flex-col gap-3">{parse(text).map(renderBlock)}</div>
}
