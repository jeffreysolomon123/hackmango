import type { Depth, FinderMode, RunMeta, StageId, Twist } from '../../../shared/finder/schemas'

export const STAGE_LABEL: Record<StageId, string> = {
  context: 'Read the hackathon',
  searchspace: 'Map the search space',
  lenses: 'Gather evidence',
  generate: 'Generate candidates',
  dedupe: 'Merge duplicates',
  novelty: 'Check novelty',
  tournament: 'Run the tournament',
  finalize: 'Write up finalists',
}

export const MODES: { id: FinderMode; label: string; hint: string }[] = [
  { id: 'theme', label: 'There is a theme', hint: 'The hackathon set a theme or track. We break it into specific, evidence-backed problems.' },
  { id: 'open', label: 'Anything goes', hint: 'No theme. We start from what you know, who you know, and what changed this year.' },
  { id: 'list', label: 'They gave us a list', hint: 'Pick from the provided problem statements, with an angle most teams will not take.' },
  { id: 'own', label: 'I already have a problem', hint: 'Pressure-test it: is it real, crowded or weak, and what is the sharpest version?' },
]

export const MODE_SHORT: Record<FinderMode, string> = { theme: 'theme', open: 'open', list: 'list', own: 'own idea' }

export const DEPTHS: { id: Depth; label: string; hint: string }[] = [
  { id: 'quick', label: 'Quick', hint: 'Pain, saturation and insider evidence; 3 generators; top 5 in a 2-round tournament.' },
  { id: 'standard', label: 'Standard', hint: 'Adds sponsor and why-now evidence; 5 generators; top 8, 3 rounds.' },
  { id: 'deep', label: 'Deep', hint: 'Every lens twice with different queries; 8 generators; top 8, 4 rounds.' },
]

export const TWISTS: { id: Twist; label: string; hint: string }[] = [
  { id: 'local', label: 'More local', hint: 'A specific place or community you can reach' },
  { id: 'technical', label: 'More technical', hint: 'A real technical core judges can see' },
  { id: 'social', label: 'More social impact', hint: 'Who is worst off, and what changes for them' },
  { id: 'riskier', label: 'Riskier', hint: 'Less obvious, bigger payoff if it lands' },
]

export const RUN_STATUS_LABEL: Record<RunMeta['status'], string> = {
  created: 'not started',
  running: 'running',
  waiting: 'waiting for you',
  done: 'done',
  failed: 'failed',
  cancelled: 'cancelled',
  interrupted: 'interrupted',
}

export const runLabel = (r: RunMeta) => {
  const when = new Date(r.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return `${when} · ${MODE_SHORT[r.mode]} · ${r.depth}${r.twist ? ` · twist: ${r.twist}` : ''} · ${RUN_STATUS_LABEL[r.status]}`
}
