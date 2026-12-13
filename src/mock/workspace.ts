// Dummy workspace data: agent, models, recent folders, rubric scores.

export const agent = {
  name: 'Claude Code',
  status: 'connected' as const,
  version: '2.1.326',
}

export const models = [
  { id: 'sonnet', label: 'Sonnet' },
  { id: 'opus', label: 'Opus' },
  { id: 'haiku', label: 'Haiku' },
  { id: 'codex', label: 'Codex' },
  { id: 'antigravity', label: 'Antigravity' },
]

export type RecentFolder = { name: string; path: string; branch: string; opened: string }

export const recentFolders: RecentFolder[] = [
  { name: 'floodline', path: 'C:\\dev\\hackathons\\example-2026\\floodline', branch: 'main', opened: '12m ago' },
  { name: 'shelter-finder', path: 'C:\\dev\\hackathons\\example-2026\\shelter-finder', branch: 'spike/map', opened: '3h ago' },
  { name: 'transit-pulse', path: 'C:\\dev\\side\\transit-pulse', branch: 'main', opened: 'yesterday' },
  { name: 'grant-radar', path: 'C:\\dev\\hackathons\\city-ai-sprint-2025\\grant-radar', branch: 'demo-day', opened: '14 Oct' },
  { name: 'pantry-sync', path: 'C:\\Users\\dev\\Documents\\projects\\volunteer-tools\\pantry-sync', branch: 'main', opened: '2 Sep' },
]

/** Rubric for the dummy event, scored 0–10. */
export const rubric = [
  { criterion: 'Impact', weight: 30, score: 8.2 },
  { criterion: 'Technical execution', weight: 25, score: 6.9 },
  { criterion: 'Originality', weight: 20, score: 7.6 },
  { criterion: 'Presentation', weight: 15, score: 5.4 },
  { criterion: 'Sponsor API use', weight: 10, score: 9.0 },
]

export const weightedScore = rubric.reduce((sum, r) => sum + (r.score * r.weight) / 100, 0)
