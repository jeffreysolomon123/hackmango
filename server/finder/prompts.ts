// Prompt templates live as markdown in server/finder/prompts/ (spec §9).
// Variables are {{name}}; every prompt starts with preamble.md.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const PROMPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'prompts')

export type PromptName =
  | 'context'
  | 'searchspace'
  | 'lens-pain'
  | 'lens-sponsor'
  | 'lens-saturation'
  | 'lens-whynow'
  | 'lens-insider'
  | 'evidence-schema'
  | 'generate'
  | 'dedupe'
  | 'novelty'
  | 'judge'
  | 'finalize'
  | 'chat'

const cache = new Map<string, string>()
const load = (name: string) => {
  if (!cache.has(name)) cache.set(name, readFileSync(join(PROMPTS_DIR, `${name}.md`), 'utf8').replace(/\r\n/g, '\n'))
  return cache.get(name)!
}

export type PromptVars = Record<string, string | number | boolean | object | null>

const str = (v: PromptVars[string]) =>
  v === null ? 'none' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v)

/** Fills {{vars}}. A missing variable is a bug, so it throws instead of leaving a hole. */
export function fill(template: string, vars: PromptVars): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    if (!(key in vars)) throw new Error(`Prompt variable {{${key}}} was not provided`)
    return str(vars[key])
  })
}

/** A full prompt: the shared preamble, then the stage template. */
export function renderPrompt(name: Exclude<PromptName, 'evidence-schema'>, vars: PromptVars): string {
  return `${load('preamble').trim()}\n\n${fill(load(name), vars).trim()}\n`
}

/** The evidence-item schema block shared by every lens prompt. */
export const evidenceSchema = (lens: string) => fill(load('evidence-schema'), { lens }).trim()
