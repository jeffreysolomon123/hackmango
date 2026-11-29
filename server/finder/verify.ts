// Evidence URL verification (spec §6, stage 3). Server code, no agent.
// HEAD first, GET as fallback, short timeout, redirects followed.
//   true  = page exists and looks related
//   false = 404/410, or a page that clearly has nothing to do with the item (dropped)
//   null  = unreachable or blocked (bots, 403, 429, 5xx, timeout): kept, never fails the stage

export type FetchLike = (url: string, init: { method: string; redirect: 'follow'; signal: AbortSignal; headers: Record<string, string> }) => Promise<{
  status: number
  headers: { get(name: string): string | null }
  text(): Promise<string>
}>

export type Verdict = true | false | null

const HEADERS = { 'User-Agent': 'hackmate-evidence-check/0.1 (+local)', Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' }
const GONE = new Set([404, 410])
const MAX_BODY = 200_000

/** The longest few words of the title: if none appear on the page, it is a different page. */
export function keyTerms(title: string) {
  return [...new Set(title.toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) ?? [])].sort((a, b) => b.length - a.length).slice(0, 5)
}

export function looksUnrelated(title: string, body: string) {
  const terms = keyTerms(title)
  if (terms.length < 2) return false // too little to judge
  const text = body.slice(0, MAX_BODY).toLowerCase()
  return !terms.some((t) => text.includes(t))
}

export async function verifyUrl(url: string, title: string, fetchImpl: FetchLike = fetch as unknown as FetchLike, timeoutMs = 6000): Promise<Verdict> {
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false
  } catch {
    return false
  }
  const attempt = async (method: 'HEAD' | 'GET') => {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
      return await fetchImpl(url, { method, redirect: 'follow', signal: ctrl.signal, headers: HEADERS })
    } finally {
      clearTimeout(t)
    }
  }
  try {
    const head = await attempt('HEAD')
    if (GONE.has(head.status)) return false
    // Many sites reject HEAD or bots; GET decides. A 2xx HEAD still gets a GET for the relatedness check.
    const get = await attempt('GET')
    if (GONE.has(get.status)) return false
    if (get.status < 200 || get.status >= 300) return null
    const type = get.headers.get('content-type') ?? ''
    if (!/html|text|json/.test(type)) return true // PDF, image…: exists, can't judge content
    const body = await get.text()
    return looksUnrelated(title, body) ? false : true
  } catch {
    return null // timeout, DNS, TLS, connection reset
  }
}

/** Verifies many URLs with a small concurrency cap; returns url -> verdict. */
export async function verifyAll(items: { url: string; title: string }[], fetchImpl?: FetchLike, concurrency = 6) {
  const out = new Map<string, Verdict>()
  const queue = [...new Map(items.map((i) => [i.url, i])).values()]
  await Promise.all(
    Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) out.set(item.url, await verifyUrl(item.url, item.title, fetchImpl))
    }),
  )
  return out
}

/** Offline stand-in for MOCK_AGENT runs: the fixtures' URLs are fictional. Reddit is "blocked", the rest verified. */
export const mockVerify = async (items: { url: string; title: string }[]) =>
  new Map<string, Verdict>(items.map((i) => [i.url, /reddit\.com/.test(i.url) ? null : true]))

export type Verifier = (items: { url: string; title: string }[]) => Promise<Map<string, Verdict>>
