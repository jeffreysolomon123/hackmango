// Where the project is in the pipeline, from the data the app already saves:
// confirmed hackathon details, the chosen problem, the blueprint, the build and the
// deck. Read-only: it only calls the existing GET endpoints.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { BlueprintResponse } from '../../shared/blueprint/schemas'
import type { BuildState } from '../../shared/build/schemas'
import type { DeckResponse } from '../../shared/deck/schemas'
import type { HackathonContext } from '../../shared/finder/schemas'
import { pipeline, type Stage, type StageStatus } from '../mock/pipeline'
import { blueprintApi } from './blueprint-api'
import { buildApi } from './build-api'
import { deckApi } from './deck-api'
import { intakeApi } from './intake-api'

export type Progress = {
  stages: Stage[]
  /** Confirmed hackathon details (name, deadline, judging criteria), if any. */
  hackathon: HackathonContext | null
  /** The finished blueprint for the chosen problem, if any. */
  blueprint: BlueprintResponse | null
  build: BuildState | null
  deck: DeckResponse | null
}

const EMPTY: Progress = { stages: stagesFrom({}), hackathon: null, blueprint: null, build: null, deck: null }

type Flags = { hackathon?: boolean; selected?: boolean; blueprint?: boolean; built?: boolean; deck?: boolean }

/** Done, current or locked for each pipeline stage: the first stage not done is current. */
export function stagesFrom(f: Flags): Stage[] {
  const done: Record<string, boolean> = {
    intake: !!f.hackathon || !!f.selected,
    finder: !!f.selected,
    blueprint: !!f.blueprint,
    build: !!f.built,
    'demo-deck': !!f.deck,
  }
  const current = pipeline.find((s) => !done[s.id])?.id
  return pipeline.map((s) => ({ ...s, status: (done[s.id] ? 'done' : s.id === current ? 'current' : 'locked') as StageStatus }))
}

/** The build GET returns its whole event log unless we pass the run we already saw. */
const buildCursor = { run: '', next: 0 }

async function loadProgress(hasSelection: boolean): Promise<Progress> {
  const [intake, blueprint, deck] = await Promise.all([
    intakeApi.get().catch(() => null),
    hasSelection ? blueprintApi.get().catch(() => null) : Promise.resolve(null),
    hasSelection ? deckApi.get().catch(() => null) : Promise.resolve(null),
  ])
  const bpDone = !!blueprint && !blueprint.stale && blueprint.state?.status === 'done' && !!blueprint.plan
  let build: BuildState | null = null
  if (bpDone) {
    const r = await buildApi.get(buildCursor.next, buildCursor.run).catch(() => null)
    build = r?.state ?? null
    if (r?.state) Object.assign(buildCursor, { run: r.state.runId, next: r.next })
  }
  const taskIds = blueprint?.plan?.milestones.flatMap((m) => m.tasks.map((t) => t.id)) ?? []
  const built = !!build && taskIds.length > 0 && taskIds.every((id) => build!.tasks[id]?.status === 'done')
  return {
    hackathon: intake?.confirmed ?? null,
    blueprint: bpDone ? blueprint : null,
    build,
    deck,
    stages: stagesFrom({
      hackathon: !!intake?.confirmed,
      selected: hasSelection,
      blueprint: bpDone,
      built,
      deck: !!deck?.deck && !deck.stale,
    }),
  }
}

/** Reloads whenever `reloadKey` changes (the shell passes the route and the selection). */
export function useProgress(enabled: boolean, hasSelection: boolean, reloadKey: string) {
  const [progress, setProgress] = useState<Progress>(EMPTY)
  const [loaded, setLoaded] = useState(false)
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const id = ++seq.current
    const next = await loadProgress(hasSelection)
    if (id !== seq.current) return
    setProgress(next)
    setLoaded(true)
  }, [hasSelection])

  useEffect(() => {
    if (enabled) void refresh()
  }, [enabled, refresh, reloadKey])

  // With no project open there is nothing to load.
  return enabled ? { progress, loaded, refresh } : { progress: EMPTY, loaded: true, refresh }
}
