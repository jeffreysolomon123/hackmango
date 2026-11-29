// Atomic file writes: write a temp file in the same directory, then rename over
// the target, so a reader never sees a half-written file (spec §3).

import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ZodType } from 'zod'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Windows can briefly refuse a rename while another handle (antivirus, indexer) has the target open. */
async function renameWithRetry(from: string, to: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(from, to)
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code
      if (attempt >= 5 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw e
      await sleep(20 * (attempt + 1))
    }
  }
}

export async function writeFileAtomic(file: string, data: string) {
  const dir = dirname(file)
  await mkdir(dir, { recursive: true })
  const tmp = join(dir, `.${basename(file)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`)
  try {
    await writeFile(tmp, data, 'utf8')
    await renameWithRetry(tmp, file)
  } catch (e) {
    await rm(tmp, { force: true })
    throw e
  }
}

/** Validates before writing, so a bad object never reaches disk. */
export async function writeJsonAtomic<T>(file: string, value: T, schema?: ZodType<T>) {
  const data = schema ? schema.parse(value) : value
  await writeFileAtomic(file, JSON.stringify(data, null, 2) + '\n')
}

/** Reads and validates a JSON file. Returns null if it is missing; throws if it is present but invalid. */
export async function readJson<T>(file: string, schema: ZodType<T>): Promise<T | null> {
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
  return schema.parse(JSON.parse(raw))
}

/** Like readJson, but a missing or invalid file both return null (used by resume: "exists and validates"). */
export async function readJsonIfValid<T>(file: string, schema: ZodType<T>): Promise<T | null> {
  try {
    return await readJson(file, schema)
  } catch {
    return null
  }
}
