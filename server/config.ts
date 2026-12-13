// Global app settings in ~/.hackmango/config.json (spec §3): recent projects,
// default agent and model tiers. Project state never goes here.

import { cpSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { ModelConfig } from '../shared/finder/schemas.ts'
import { readJsonIfValid, writeJsonAtomic } from './storage/atomic.ts'

const TierModels = z.object({ cheap: z.string().default(''), standard: z.string().default(''), strong: z.string().default('') })

export const AppConfig = z.object({
  recentProjects: z.array(z.object({ path: z.string(), openedAt: z.string() })).default([]),
  lastProject: z.string().nullable().default(null),
  defaultAgent: z.enum(['claude-code', 'codex', 'antigravity']).default('claude-code'),
  /** Passed to the CLI as --model. Aliases (haiku, sonnet, opus) or full ids. */
  models: ModelConfig.default({ cheap: 'haiku', standard: 'sonnet', strong: 'opus' }),
  /**
   * The pipeline's tiers for the other agents. `models` above holds Claude names; Codex
   * and Antigravity map cheap/standard/strong to these. Empty = the CLI's own default.
   */
  agentModels: z
    .object({
      codex: TierModels.default({ cheap: '', standard: '', strong: '' }),
      antigravity: TierModels.default({ cheap: '', standard: '', strong: '' }),
    })
    .default({ codex: { cheap: '', standard: '', strong: '' }, antigravity: { cheap: '', standard: '', strong: '' } }),
  maxConcurrentAgents: z.number().int().min(1).max(8).default(3),
  agentTimeoutMs: z.number().int().positive().default(6 * 60_000),
})
export type AppConfig = z.infer<typeof AppConfig>

/**
 * ~/.hackmango. The app was called hackmate before: the first run after the rename
 * copies ~/.hackmate across (recent projects, agent choice, token measurements) and
 * leaves the old folder in place.
 */
export function defaultConfigDir(home = homedir()): string {
  const dir = join(home, '.hackmango')
  const legacy = join(home, '.hackmate')
  if (!existsSync(dir) && existsSync(legacy)) {
    try {
      cpSync(legacy, dir, { recursive: true })
    } catch {
      /* start fresh rather than fail */
    }
  }
  return dir
}

export class ConfigStore {
  private cache: AppConfig | null = null
  readonly dir: string

  constructor(dir?: string) {
    this.dir = dir ?? defaultConfigDir()
  }

  get file() {
    return join(this.dir, 'config.json')
  }

  async read(): Promise<AppConfig> {
    if (!this.cache) this.cache = (await readJsonIfValid(this.file, AppConfig)) ?? AppConfig.parse({})
    return this.cache
  }

  async update(fn: (c: AppConfig) => AppConfig | void): Promise<AppConfig> {
    const current = structuredClone(await this.read())
    const next = AppConfig.parse(fn(current) ?? current)
    await writeJsonAtomic(this.file, next)
    this.cache = next
    return next
  }

  async rememberProject(path: string) {
    return this.update((c) => {
      c.recentProjects = [{ path, openedAt: new Date().toISOString() }, ...c.recentProjects.filter((r) => r.path !== path)].slice(0, 10)
      c.lastProject = path
    })
  }
}
