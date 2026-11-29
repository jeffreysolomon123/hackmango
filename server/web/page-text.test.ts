import { describe, expect, it } from 'vitest'
import type { FetchLike } from '../finder/verify.ts'
import { enoughText, findSubpages, htmlToText, pageReader } from './page-text.ts'

const HOME = `<!doctype html><html><head><title>Relate Hackathon - Devpost</title><style>.x{}</style><script>var a = "Judging";</script></head>
<body><nav><a href="/rules">Rules</a> <a href="https://relate.devpost.com/resources?x=1">Resources</a> <a href="/project-gallery">Gallery</a>
<a href="https://other.example.com/rules">elsewhere</a></nav>
<h2>Judging Criteria</h2><ul><li>Creativity: 10 points</li><li>Usefulness: 20&nbsp;points</li></ul>
<p>Deadline: Dec 11, 2026 &#64; 6:00pm PST &amp; more</p></body></html>`

const res = (status: number, body: string, type = 'text/html; charset=utf-8') => ({ status, headers: { get: (n: string) => (n === 'content-type' ? type : null) }, text: async () => body })

describe('htmlToText', () => {
  it('keeps visible text with line breaks, drops scripts and styles, decodes entities', () => {
    const t = htmlToText(HOME)
    expect(t).toContain('# Relate Hackathon - Devpost')
    expect(t).toContain('## Judging Criteria')
    expect(t).toContain('- Creativity: 10 points')
    expect(t).toContain('Usefulness: 20 points')
    expect(t).toContain('Deadline: Dec 11, 2026 @ 6:00pm PST & more')
    expect(t).not.toContain('var a')
  })
})

describe('findSubpages', () => {
  it('finds same-site rules/resources links only', () => {
    expect(findSubpages(HOME, 'https://relate.devpost.com/').sort()).toEqual(['https://relate.devpost.com/resources', 'https://relate.devpost.com/rules'])
  })
})

describe('pageReader', () => {
  it('reads the page and its subpages, skipping ones that fail', async () => {
    const fetchImpl: FetchLike = async (url) => {
      if (url === 'https://relate.devpost.com/') return res(200, HOME)
      if (url.endsWith('/rules')) return res(200, '<p>Prizes: Mac Studio $3,799</p>')
      return res(404, 'nope')
    }
    const pages = await pageReader(fetchImpl)('https://relate.devpost.com/')
    expect(pages.map((p) => p.url)).toEqual(['https://relate.devpost.com/', 'https://relate.devpost.com/rules'])
    expect(pages[1].text).toContain('Mac Studio $3,799')
  })

  it('never throws: network errors, non-HTML and bad URLs give nothing usable', async () => {
    const boom: FetchLike = async () => {
      throw new Error('ECONNRESET')
    }
    expect(await pageReader(boom)('https://x.dev/')).toEqual([])
    expect(await pageReader(boom)('file:///etc/passwd')).toEqual([])
    const pdf: FetchLike = async () => res(200, '%PDF', 'application/pdf')
    expect(enoughText(await pageReader(pdf)('https://x.dev/'))).toBe(false)
  })
})
