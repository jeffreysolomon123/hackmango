// Dummy build plan. Hours are event hours (0–48).

export type Slice = {
  name: string
  start: number
  end: number
  status: 'done' | 'current' | 'next' | 'rest' | 'buffer'
  output: string
}

export const slices: Slice[] = [
  { name: 'Data spine', start: 14, end: 19, status: 'current', output: 'County feed ingest + /report endpoint' },
  { name: 'Risk map', start: 19, end: 24, status: 'next', output: 'Mapline map with per-block risk' },
  { name: 'Alert loop', start: 24, end: 29, status: 'next', output: 'Relay SMS in and out, end to end' },
  { name: 'Sleep', start: 29, end: 35, status: 'rest', output: '6h, non-negotiable' },
  { name: 'Demo polish', start: 35, end: 40, status: 'next', output: 'Seed data, judge-phone flow' },
  { name: 'Deck + video', start: 40, end: 44, status: 'next', output: 'Slides, backup recording' },
  { name: 'Buffer + submit', start: 44, end: 48, status: 'buffer', output: 'Fix, test links, submit' },
]

export const scopeGuard = {
  needed: 24,
  available: 27,
  buffer: 3,
  minBuffer: 4,
  suggestion: 'Move "report photos" to should-have, or cut "confidence badge".',
}

export const scope = {
  must: [
    { item: 'Ingest county gauge feed', est: 3 },
    { item: 'SMS report reply ("gauge 4.2")', est: 4 },
    { item: 'Per-block risk score', est: 5 },
    { item: 'Map of at-risk blocks', est: 5 },
    { item: 'Outbound SMS alert', est: 4 },
    { item: 'Report photos', est: 3 },
  ],
  should: [
    { item: 'Confidence badge on map', est: 2 },
    { item: 'Resident opt-in page', est: 2 },
    { item: 'Alert dedupe window', est: 1 },
  ],
  cut: [
    { item: 'Admin dashboard', est: 5 },
    { item: 'Multi-language SMS', est: 4 },
    { item: 'Resident accounts', est: 3 },
    { item: 'Historical charts', est: 2 },
  ],
}
