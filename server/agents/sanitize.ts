// Short, safe one-line summaries of tool calls for the live feed (spec §7:
// agent_event is "sanitized, short"). Never echoes file contents or long text.

const MAX = 120

export function oneLine(s: string, max = MAX) {
  const flat = s.replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat
}

function shortUrl(raw: string) {
  try {
    const u = new URL(raw)
    return oneLine(u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/$/, ''))
  } catch {
    return oneLine(raw)
  }
}

const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p

export function summarizeToolInput(tool: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>
  const str = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '')
  switch (tool) {
    case 'WebSearch':
      return oneLine(str('query'))
    case 'WebFetch':
      return shortUrl(str('url'))
    case 'Read':
      return base(str('file_path'))
    case 'Grep':
      return oneLine(str('pattern'), 60)
    case 'Glob':
      return oneLine(str('pattern'), 60)
    default:
      return ''
  }
}

export function summarizeToolResult(content: unknown): string {
  if (typeof content === 'string') return `${content.length.toLocaleString('en-US')} chars`
  if (Array.isArray(content)) return `${content.length} part${content.length === 1 ? '' : 's'}`
  return ''
}

/** "WebSearch x4", "WebFetch x2" for the call log. */
export function countTools(tools: string[]) {
  const counts = new Map<string, number>()
  for (const t of tools) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts].map(([t, n]) => (n > 1 ? `${t} x${n}` : t))
}

/** Rough classification of failure text from a CLI. */
export function classifyFailure(text: string): 'quota' | 'auth' | null {
  if (/rate.?limit|usage limit|quota|\b429\b|overloaded|limit reached|too many requests/i.test(text)) return 'quota'
  if (/not logged in|please (run )?.?\/?login|authenticat|\b401\b|invalid api key|credential|unauthori[sz]ed/i.test(text)) return 'auth'
  return null
}
