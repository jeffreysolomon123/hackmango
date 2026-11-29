import { describe, expect, it } from 'vitest'
import { looksUnrelated, verifyAll, verifyUrl, type FetchLike } from './verify.ts'

type Reply = { status: number; type?: string; body?: string } | 'timeout' | 'dns'

/** A fake HTTP layer: per URL, what HEAD and GET return. */
function fakeFetch(table: Record<string, { head: Reply; get?: Reply }>) {
  const calls: string[] = []
  const impl: FetchLike = async (url, init) => {
    calls.push(`${init.method} ${url}`)
    const row = table[url]
    const reply = init.method === 'HEAD' ? row.head : (row.get ?? row.head)
    if (reply === 'timeout')
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
    if (reply === 'dns') throw new Error('getaddrinfo ENOTFOUND')
    return {
      status: reply.status,
      headers: { get: (n: string) => (n === 'content-type' ? (reply.type ?? 'text/html') : null) },
      text: async () => reply.body ?? '',
    }
  }
  return { impl, calls }
}

const TITLE = 'Flood alerts always arrive late on our street'

describe('verifyUrl', () => {
  it('200 with a related page → true', async () => {
    const { impl } = fakeFetch({ 'https://a.test/x': { head: { status: 200 }, get: { status: 200, body: '<title>Flood alerts arrive late</title>' } } })
    expect(await verifyUrl('https://a.test/x', TITLE, impl)).toBe(true)
  })

  it('404 or 410 → false (dropped)', async () => {
    const { impl } = fakeFetch({ 'https://a.test/gone': { head: { status: 404 } }, 'https://a.test/gone2': { head: { status: 200 }, get: { status: 410 } } })
    expect(await verifyUrl('https://a.test/gone', TITLE, impl)).toBe(false)
    expect(await verifyUrl('https://a.test/gone2', TITLE, impl)).toBe(false)
  })

  it('HEAD rejected (405) falls back to GET', async () => {
    const { impl, calls } = fakeFetch({ 'https://a.test/h': { head: { status: 405 }, get: { status: 200, body: 'river flood alerts' } } })
    expect(await verifyUrl('https://a.test/h', TITLE, impl)).toBe(true)
    expect(calls).toEqual(['HEAD https://a.test/h', 'GET https://a.test/h'])
  })

  it('blocked (403, 429, 503) → null, kept', async () => {
    for (const status of [403, 429, 503]) {
      const { impl } = fakeFetch({ 'https://reddit.test/r': { head: { status } } })
      expect(await verifyUrl('https://reddit.test/r', TITLE, impl), String(status)).toBeNull()
    }
  })

  it('timeout and DNS failure → null, never throws', async () => {
    const { impl } = fakeFetch({ 'https://slow.test/': { head: 'timeout' }, 'https://nope.test/': { head: 'dns' } })
    expect(await verifyUrl('https://slow.test/', TITLE, impl, 50)).toBeNull()
    expect(await verifyUrl('https://nope.test/', TITLE, impl)).toBeNull()
  })

  it('a page that has nothing to do with the item → false', async () => {
    const { impl } = fakeFetch({ 'https://a.test/other': { head: { status: 200 }, get: { status: 200, body: '<title>Best pizza recipes</title> dough cheese oven' } } })
    expect(await verifyUrl('https://a.test/other', TITLE, impl)).toBe(false)
  })

  it('non-text content (PDF) exists → true without a content check', async () => {
    const { impl } = fakeFetch({ 'https://a.test/x.pdf': { head: { status: 200 }, get: { status: 200, type: 'application/pdf' } } })
    expect(await verifyUrl('https://a.test/x.pdf', TITLE, impl)).toBe(true)
  })

  it('malformed or non-http URLs → false without a request', async () => {
    const { impl, calls } = fakeFetch({})
    expect(await verifyUrl('not a url', TITLE, impl)).toBe(false)
    expect(await verifyUrl('javascript:alert(1)', TITLE, impl)).toBe(false)
    expect(calls).toEqual([])
  })

  it('verifyAll checks each URL once', async () => {
    const { impl, calls } = fakeFetch({ 'https://a.test/1': { head: { status: 200 }, get: { status: 200, body: 'flood alerts' } } })
    const map = await verifyAll(
      [
        { url: 'https://a.test/1', title: TITLE },
        { url: 'https://a.test/1', title: TITLE },
      ],
      impl,
    )
    expect(map.get('https://a.test/1')).toBe(true)
    expect(calls).toHaveLength(2) // one HEAD + one GET, not doubled
  })

  it('looksUnrelated needs at least two key terms to judge', () => {
    expect(looksUnrelated('Hi', 'anything')).toBe(false)
  })
})
