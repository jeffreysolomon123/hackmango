import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { tempDir } from '../test-utils.ts'
import { readJson, readJsonIfValid, writeFileAtomic, writeJsonAtomic } from './atomic.ts'

const Thing = z.object({ n: z.number() })

describe('atomic writes', () => {
  it('creates missing directories and writes the content', async () => {
    const dir = await tempDir()
    const file = join(dir, 'a', 'b', 'x.json')
    await writeJsonAtomic(file, { n: 1 }, Thing)
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ n: 1 })
  })

  it('overwrites and leaves no temp files behind', async () => {
    const dir = await tempDir()
    const file = join(dir, 'x.json')
    for (let i = 0; i < 5; i++) await writeJsonAtomic(file, { n: i }, Thing)
    expect(await readJson(file, Thing)).toEqual({ n: 4 })
    expect(await readdir(dir)).toEqual(['x.json'])
  })

  it('never writes an object that fails validation, and keeps the old file', async () => {
    const dir = await tempDir()
    const file = join(dir, 'x.json')
    await writeJsonAtomic(file, { n: 1 }, Thing)
    await expect(writeJsonAtomic(file, { n: 'two' } as never, Thing)).rejects.toThrow()
    expect(await readJson(file, Thing)).toEqual({ n: 1 })
    expect(await readdir(dir)).toEqual(['x.json'])
  })

  it('concurrent writers always leave one complete, valid file', async () => {
    const dir = await tempDir()
    const file = join(dir, 'x.json')
    const big = (n: number) => ({ n, pad: 'x'.repeat(200_000) })
    await Promise.all(Array.from({ length: 10 }, (_, i) => writeFileAtomic(file, JSON.stringify(big(i)))))
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    expect(parsed.pad.length).toBe(200_000)
    expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('readJson: null when missing, throws when invalid; readJsonIfValid: null for both', async () => {
    const dir = await tempDir()
    const missing = join(dir, 'none.json')
    const broken = join(dir, 'broken.json')
    const wrong = join(dir, 'wrong.json')
    await writeFile(broken, '{"n": 1', 'utf8')
    await writeFile(wrong, '{"n": "1"}', 'utf8')
    expect(await readJson(missing, Thing)).toBeNull()
    await expect(readJson(broken, Thing)).rejects.toThrow()
    await expect(readJson(wrong, Thing)).rejects.toThrow()
    expect(await readJsonIfValid(broken, Thing)).toBeNull()
    expect(await readJsonIfValid(wrong, Thing)).toBeNull()
  })
})
