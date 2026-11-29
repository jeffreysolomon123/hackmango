import { describe, expect, it } from 'vitest'
import { extractLastJson, JsonExtractError, lastJsonBlock } from './extract-json.ts'

describe('JSON extraction', () => {
  it('takes the LAST fenced json block', () => {
    const text = 'Draft:\n```json\n{"v": 1}\n```\nRevised:\n```json\n{"v": 2}\n```'
    expect(extractLastJson(text)).toEqual({ v: 2 })
  })

  it('accepts an uppercase tag, CRLF line endings and trailing prose', () => {
    expect(extractLastJson('ok\r\n```JSON\r\n{"a": [1, 2]}\r\n```\r\nthanks')).toEqual({ a: [1, 2] })
  })

  it('ignores fences in other languages', () => {
    expect(lastJsonBlock('```ts\nconst a = 1\n```\n```json\n{"x": true}\n```\n```bash\nls\n```')).toBe('{"x": true}')
  })

  it('keeps backticks that appear inside JSON strings', () => {
    expect(extractLastJson('```json\n{"code": "use `npm test`"}\n```')).toEqual({ code: 'use `npm test`' })
  })

  it('no block → no_block', () => {
    expect(() => extractLastJson('I could not find anything.')).toThrow(JsonExtractError)
    try {
      extractLastJson('{"bare": "json without a fence"}')
    } catch (e) {
      expect((e as JsonExtractError).reason).toBe('no_block')
    }
  })

  it('an unclosed fence (cut-off output) counts as no block', () => {
    expect(() => extractLastJson('```json\n{"a": 1')).toThrow(/no fenced/)
  })

  it('malformed JSON → invalid_json', () => {
    try {
      extractLastJson('```json\n{"a": 1,}\n```')
      expect.unreachable()
    } catch (e) {
      expect((e as JsonExtractError).reason).toBe('invalid_json')
    }
  })
})
