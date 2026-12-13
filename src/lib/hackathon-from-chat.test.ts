import { describe, expect, it } from 'vitest'
import { mergeHackathon, splitHackathon } from './hackathon-from-chat'

const reply = `Got it. Still missing: prizes.

\`\`\`hackathon
{"name": "Mango Jam", "url": "devpost.com/mango", "deadline": "2026-12-20T18:00:00+05:30",
 "judgingCriteria": [{"name": "Impact", "weight": 40}, {"name": ""}]}
\`\`\``

describe('splitHackathon', () => {
  it('takes the block out of the text and parses it', () => {
    const { text, draft } = splitHackathon(reply)
    expect(text).toBe('Got it. Still missing: prizes.')
    expect(draft?.name).toBe('Mango Jam')
  })
  it('hides a block that is still arriving, without a draft', () => {
    const { text, draft } = splitHackathon(reply.slice(0, reply.indexOf('"url"')))
    expect(text).toBe('Got it. Still missing: prizes.')
    expect(draft).toBeNull()
  })
  it('leaves text without a block alone', () => {
    expect(splitHackathon('hello')).toEqual({ text: 'hello', draft: null })
  })
})

describe('mergeHackathon', () => {
  it('builds valid details from a draft', () => {
    const ctx = mergeHackathon(splitHackathon(reply).draft!, null)!
    expect(ctx.url).toBe('https://devpost.com/mango')
    expect(ctx.platform).toBe('devpost')
    expect(ctx.deadline).toBe('2026-12-20T12:30:00.000Z')
    expect(ctx.judgingCriteria).toEqual([{ name: 'Impact', weight: 40, description: null }])
    expect(ctx.missingFields).toEqual(['theme', 'submissionRequirements'])
  })
  it('keeps saved fields the chat did not mention', () => {
    const saved = mergeHackathon({ name: 'Old', theme: 'Climate', submissionRequirements: ['Video'] }, null)!
    const ctx = mergeHackathon({ name: 'New', deadline: 'not a date' }, saved)!
    expect(ctx.name).toBe('New')
    expect(ctx.theme).toBe('Climate')
    expect(ctx.submissionRequirements).toEqual(['Video'])
    expect(ctx.deadline).toBeNull()
  })
})
