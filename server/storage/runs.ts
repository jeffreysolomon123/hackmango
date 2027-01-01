// Run files inside the project folder (spec §3):
//   <project>/.hackmango/finder/runs/<runId>/{run.json, events.jsonl, stages/*.json}

import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import {
  RunMeta,
  STAGE_IDS,
  type CreateRunRequest,
  type ModelConfig,
  type StageId,
  type StageState,
  type Twist,
} from '../../shared/finder/schemas.ts'
import { readJson, readJsonIfValid, writeJsonAtomic } from './atomic.ts'
import { EventLog } from './events.ts'

export const hackmangoDir = (project: string) => join(project, '.hackmango')

/**
 * The folder was called .hackmate before the rename. Opening such a project moves it
 * to .hackmango once. Returns true when it moved something.
 */
export async function migrateProjectDir(project: string): Promise<boolean> {
  const legacy = join(project, '.hackmate')
  if (existsSync(hackmangoDir(project)) || !existsSync(legacy)) return false
  await rename(legacy, hackmangoDir(project))
  return true
}
export const runsDir = (project: string) => join(hackmangoDir(project), 'finder', 'runs')
export const runDir = (project: string, runId: string) => join(runsDir(project), runId)
export const runFile = (project: string, runId: string) => join(runDir(project, runId), 'run.json')
export const eventsFile = (project: string, runId: string) => join(runDir(project, runId), 'events.jsonl')
export const stagesDir = (project: string, runId: string) => join(runDir(project, runId), 'stages')

/** Stage file names. Lens and generator stages write one file per part. */
export const STAGE_FILE: Record<StageId, (part?: string) => string> = {
  context: () => '01-context.json',
  searchspace: () => '02-searchspace.json',
  lenses: (lens) => `03-lens-${lens}.json`,
  generate: (gen) => `04-candidates-${gen}.json`,
  dedupe: () => '05-deduped.json',
  novelty: () => '06-novelty.json',
  tournament: () => '07-tournament.json',
  finalize: () => '08-finalists.json',
}
export const stageFile = (project: string, runId: string, stage: StageId, part?: string) =>
  join(stagesDir(project, runId), STAGE_FILE[stage](part))

/** Sortable, readable, unguessable: 20261127-183205-a1b2c3. */
export function newRunId(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`
  return `${stamp}-${randomBytes(3).toString('hex')}`
}

/** Run ids only ever come from newRunId; anything else in a URL is rejected before touching the disk. */
export const isRunId = (id: string) => /^\d{8}-\d{6}-[0-9a-f]{6}$/.test(id)

const emptyStage = (): StageState => ({ status: 'pending', startedAt: null, finishedAt: null, error: null, progress: null })

export async function createRun(
  project: string,
  req: CreateRunRequest,
  models: ModelConfig,
  opts: { parentRunId?: string; twist?: Twist } = {},
): Promise<RunMeta> {
  const now = new Date()
  const meta: RunMeta = {
    id: newRunId(now),
    parentRunId: opts.parentRunId ?? null,
    twist: opts.twist ?? null,
    mode: req.mode,
    depth: req.depth,
    status: 'created',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    stages: Object.fromEntries(STAGE_IDS.map((s) => [s, emptyStage()])) as RunMeta['stages'],
    models: { ...models, ...req.models },
    inputs: req.inputs,
    agentCalls: 0,
    ownerId: null,
    contextConfirmed: false,
    finishEarly: false,
    message: null,
    reason: null,
  }
  await writeJsonAtomic(runFile(project, meta.id), meta, RunMeta)
  await EventLog.open(meta.id, eventsFile(project, meta.id)) // creates an empty events.jsonl
  return meta
}

export const readRun = (project: string, runId: string) => readJson(runFile(project, runId), RunMeta)

export async function writeRun(project: string, meta: RunMeta) {
  meta.updatedAt = new Date().toISOString()
  await writeJsonAtomic(runFile(project, meta.id), meta, RunMeta)
}

/** All runs in the project, newest first. Unreadable run folders are skipped. */
export async function listRuns(project: string): Promise<RunMeta[]> {
  let ids: string[]
  try {
    ids = await readdir(runsDir(project))
  } catch {
    return []
  }
  const metas = await Promise.all(ids.filter(isRunId).map((id) => readJsonIfValid(runFile(project, id), RunMeta)))
  return metas.filter((m): m is RunMeta => m !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * Server start / project open: any run or stage marked `running` (or a run marked
 * `waiting` that was mid-flight) whose owner is not this server process has no live
 * process behind it, so it becomes `interrupted` (spec §3). Returns the ids changed.
 */
export async function recoverInterrupted(project: string, currentOwnerId: string): Promise<string[]> {
  const changed: string[] = []
  for (const meta of await listRuns(project)) {
    if (meta.ownerId === currentOwnerId) continue
    const runRunning = meta.status === 'running'
    const runningStages = (Object.keys(meta.stages) as StageId[]).filter((s) => meta.stages[s].status === 'running')
    if (!runRunning && runningStages.length === 0) continue
    for (const s of runningStages) meta.stages[s].status = 'interrupted'
    if (runRunning) meta.status = 'interrupted'
    meta.ownerId = null
    await writeRun(project, meta)
    const log = await EventLog.open(meta.id, eventsFile(project, meta.id))
    await log.append({ type: 'run_interrupted', reason: 'The server stopped while this run was in progress.' })
    changed.push(meta.id)
  }
  return changed
}
