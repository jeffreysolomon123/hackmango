// Structured output contract (spec §5): take the LAST fenced ```json block from
// the agent's final text and parse it.

export class JsonExtractError extends Error {
  readonly reason: 'no_block' | 'invalid_json'
  constructor(reason: 'no_block' | 'invalid_json', message: string) {
    super(message)
    this.reason = reason
  }
}

/**
 * Finds every ```json … ``` fence (case-insensitive language tag) and returns the
 * text of the last one. A fence opened but never closed (output cut off) counts
 * as no block.
 */
export function lastJsonBlock(text: string): string | null {
  const fence = /```[ \t]*json[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```/gi
  let last: string | null = null
  for (const m of text.matchAll(fence)) last = m[1]
  return last
}

export function extractLastJson(text: string): unknown {
  const block = lastJsonBlock(text)
  if (block === null) throw new JsonExtractError('no_block', 'The answer had no fenced ```json block.')
  try {
    return JSON.parse(block)
  } catch (e) {
    throw new JsonExtractError('invalid_json', `The json block is not valid JSON: ${(e as Error).message}`)
  }
}
