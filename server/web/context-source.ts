// What the context-extraction agent gets: the hackathon page's real text, read by
// the server (see page-text.ts), plus anything the user pasted. Web tools are only
// handed over when the server could not get enough text (JS-only page, blocked).

import { enoughText, pagesForPrompt, type PageReader } from './page-text.ts'

const WEB = ['WebSearch', 'WebFetch']

export async function contextSource(
  source: { url: string | null; text: string | null },
  readPages: PageReader,
  onActivity?: (tool: string, summary: string) => void,
) {
  const pages = source.url ? await readPages(source.url) : []
  for (const p of pages)
    onActivity?.('Read', `${p.url.replace(/^https?:\/\//, '')} · ${p.text ? `${p.text.length.toLocaleString('en-US')} chars` : `HTTP ${p.status}`}`)
  const got = enoughText(pages)
  const pasted = [source.text?.trim() ? `=== Pasted by the user ===\n${source.text.trim()}` : '', got ? pagesForPrompt(pages) : '']
    .filter(Boolean)
    .join('\n\n')
  const url = !source.url
    ? '(no URL: use the pasted text only)'
    : got
      ? `${source.url} (already read for you: the text of this page and its subpages is below. Use it; do not fetch these pages again.)`
      : source.url
  return {
    vars: { url, pastedText: pasted || '(none)' },
    tools: source.url && !got ? WEB : [],
    pagesRead: got ? pages.filter((p) => p.text).length : 0,
    /** The site refused or hid its content from hackmate (403, JS-only page): worth telling the user. */
    blocked: !!source.url && !got,
  }
}
