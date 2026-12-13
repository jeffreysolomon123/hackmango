// Pipeline modules shown in the sidebar. Intake, Finder and Blueprint statuses are
// live (confirmed hackathon details, the selected problem); the rest are dummy pages.

export type StageStatus = 'done' | 'current' | 'locked'

export type Stage = {
  id: string
  label: string
  path: string
  status: StageStatus
}

export const pipeline: Stage[] = [
  { id: 'intake', label: 'Details', path: '/intake', status: 'done' },
  { id: 'finder', label: 'Idea', path: '/finder', status: 'current' },
  { id: 'blueprint', label: 'Plan', path: '/blueprint', status: 'locked' },
  { id: 'build', label: 'Build', path: '/build', status: 'locked' },
  { id: 'demo-deck', label: 'Deck', path: '/demo-deck', status: 'locked' },
]

/**
 * Real statuses. Intake is done once hackathon details are confirmed; Finder is current
 * after that (it stays reachable before, for runs without a hackathon page) and done once
 * a problem is chosen, which makes Blueprint current.
 */
export function livePipeline(hasSelection: boolean, hasHackathon: boolean): Stage[] {
  const intakeDone = hasHackathon || hasSelection
  const status: Record<string, StageStatus> = {
    intake: intakeDone ? 'done' : 'current',
    finder: hasSelection ? 'done' : intakeDone ? 'current' : 'locked',
    blueprint: hasSelection ? 'current' : 'locked',
  }
  return pipeline.map((s) => (s.id in status ? { ...s, status: status[s.id] } : s))
}

export const STATUS_LABEL: Record<StageStatus, string> = {
  done: 'done',
  current: 'in progress',
  locked: 'locked',
}
