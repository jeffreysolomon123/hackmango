// Global app settings in ~/.hackmate/config.json (spec §3): recent projects,
// default agent and model tiers. Project state never goes here.

import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { ModelConfig } from '../shared/finder/schemas.ts'
import { readJsonIfValid, writeJsonAtomic } from './storage/atomic.ts'

export const AppConfig = z.object({
  recentProjects: z.array(z.object({ path: z.string(), openedAt: z.string() })).default([]),
  lastProject: z.string().nullable().default(null),
  defaultAgent: z.enum(['claude-code', 'codex']).default('claude-code'),
  /** Passed to the CLI as --model. Aliases (haiku, sonnet, opus) or full ids. */
  models: ModelConfig.default({ cheap: 'haiku', standard: 'sonnet', strong: 'opus' }),
  maxConcurrentAgents: z.number().int().min(1).max(8).default(3),
  agentTimeoutMs: z.number().int().positive().default(6 * 60_000),
})
export type AppConfig = z.infer<typeof AppConfig>

export class ConfigStore {
  private cache: AppConfig | null = null
  readonly dir: string

  constructor(dir: string = join(homedir(), '.hackmate')) {
    this.dir = dir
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
