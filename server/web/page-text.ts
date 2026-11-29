// Reads a hackathon page and its rules/details subpages as plain text, in server
// code. Claude Code's WebFetch hands the agent a small-model summary of a page,
// which drops most of a long rules page (judging, prizes, deadline); feeding the
// agent the real text is more reliable, faster and cheaper.

import type { FetchLike } from '../finder/verify.ts'

export type PageText = { url: string; status: number; text: string }
export type PageReader = (url: string) => Promise<PageText[]>

// Plain and honest on purpose: Cloudflare (Devpost) answers 403 to a non-browser
// that sends browser-style Accept headers, but lets this through.
const HEADERS = { 'User-Agent': 'hackmate/0.1 (local hackathon co-pilot)', Accept: '*/*', 'Accept-Language': 'en' }
const MAX_BODY = 3_000_000
const MAX_PAGE_TEXT = 40_000
const MAX_SUBPAGES = 4
/** Subpages worth reading, by the last path segment. Devpost uses /rules and /resources. */
const SUBPAGE = /^(rules|official-rules|resources|details|prizes|judging|faq|schedule|tracks|challenges|problem-statements|about)$/i

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', middot: '·', bull: '•' }

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

/** Visible text of an HTML page, with line breaks kept at block boundaries. */
export function htmlToText(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim()
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|section|article|header|footer|li|ul|ol|tr|table|h[1-6]|dd|dt|blockquote|pre|nav|main|aside)>/gi, '\n')
    .replace(/<(h[1-6])\b[^>]*>/gi, '\n## ')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
  const text = decode(body)
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .filter((l, i, a) => l && !(l === '-' || l === '##') && l !== a[i - 1])
    .join('\n')
  return (title ? `# ${decode(title)}\n` : '') + text
}

/** Same-site links whose last path segment looks like rules/details/resources. */
export function findSubpages(html: string, base: string): string[] {
  const origin = new URL(base)
  const out = new Set<string>()
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["']/gi)) {
    let u: URL
    try {
      u = new URL(decode(m[1]), base)
    } catch {
      continue
    }
    if (u.host !== origin.host || !/^https?:$/.test(u.protocol)) continue
    const last = u.pathname.replace(/\/+$/, '').split('/').pop() ?? ''
    if (!SUBPAGE.test(last)) continue
    u.search = ''
    u.hash = ''
    if (u.href.replace(/\/+$/, '') !== origin.href.replace(/\/+$/, '')) out.add(u.href)
  }
  return [...out].slice(0, MAX_SUBPAGES)
}

async function getHtml(url: string, fetchImpl: FetchLike, timeoutMs: number) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal, headers: HEADERS })
    const type = res.headers.get('content-type') ?? ''
    if (!/html|text/.test(type)) return { status: res.status, html: '' }
    return { status: res.status, html: (await res.text()).slice(0, MAX_BODY) }
  } finally {
    clearTimeout(t)
  }
}

/** The page plus its rules/details subpages. Never throws: unreachable pages are just left out. */
export function pageReader(fetchImpl: FetchLike = fetch as unknown as FetchLike, timeoutMs = 15_000): PageReader {
  return async (url) => {
    try {
      const u = new URL(url)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return []
    } catch {
      return []
    }
    const pages: PageText[] = []
    let main: { status: number; html: string }
    try {
      main = await getHtml(url, fetchImpl, timeoutMs)
    } catch {
      return []
    }
    if (main.status < 200 || main.status >= 300 || !main.html) return main.status ? [{ url, status: main.status, text: '' }] : []
    pages.push({ url, status: main.status, text: htmlToText(main.html).slice(0, MAX_PAGE_TEXT) })
    const subs = await Promise.all(
      findSubpages(main.html, url).map(async (s) => {
        try {
          const r = await getHtml(s, fetchImpl, timeoutMs)
          return r.status >= 200 && r.status < 300 && r.html ? { url: s, status: r.status, text: htmlToText(r.html).slice(0, MAX_PAGE_TEXT) } : null
        } catch {
          return null
        }
      }),
    )
    for (const s of subs) if (s) pages.push(s)
    return pages
  }
}

/** Offline stand-in for MOCK_AGENT and tests: reads nothing, so the agent falls back to its own tools. */
export const noPageReader: PageReader = async () => []

/** Enough real text that the agent does not need to browse (a JS-only page yields almost none). */
export const enoughText = (pages: PageText[]) => pages.reduce((a, p) => a + p.text.length, 0) >= 1500

/** Page texts as one block for the prompt. */
export const pagesForPrompt = (pages: PageText[]) => pages.map((p) => `=== Page: ${p.url} ===\n${p.text}`).join('\n\n')
