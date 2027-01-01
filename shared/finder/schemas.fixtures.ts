// Valid example objects for every schema. Used by tests; the mock adapter will
// build on the same shapes. All data is fictional.

import type {
  CreateRunRequest,
  EvidenceItem,
  Finalist,
  HackathonContext,
  NoveltyCheck,
  ProblemCandidate,
  RunInputs,
  RunMeta,
  UserProfile,
} from './schemas.ts'

export const validContext: HackathonContext = {
  name: 'Example Hackathon 2026',
  platform: 'devpost',
  url: 'https://example-hackathon.dev/2026',
  deadline: '2026-11-30T14:00:00Z',
  theme: 'Tools for local civic resilience',
  providedProblemStatements: [],
  judgingCriteria: [
    { name: 'Impact', weight: 30, description: 'Who is helped, how much, how soon.' },
    { name: 'Technical execution', weight: null, description: null },
  ],
  sponsors: [{ name: 'Mapline', tech: ['vector tiles', 'geocoding'], prizeTrack: 'Best use of Mapline' }],
  submissionRequirements: ['Public repo', 'Demo video under 3 minutes'],
  prizes: [{ name: 'Best use of Mapline', value: '$2,500', sponsor: 'Mapline' }],
  teamLimits: 'Up to 4 people',
  missingFields: ['judging weights for 1 criterion'],
  confidence: 0.8,
}

export const validProfile: UserProfile = {
  hoursAvailable: 31,
  teamSize: 3,
  skills: ['TypeScript', 'React', 'Postgres'],
  interests: ['climate', 'local government'],
  insiderAccess: 'I volunteer with a flood-response group and we coordinate in a WhatsApp group.',
  ownProblem: null,
}

export const validInputs: RunInputs = {
  hackathonUrl: 'https://example-hackathon.dev/2026',
  hackathonText: null,
  theme: 'civic resilience',
  statementList: null,
  profile: validProfile,
}

export const validEvidence: EvidenceItem = {
  id: 'E-pain-001',
  lens: 'pain',
  sourceType: 'reddit',
  url: 'https://www.reddit.com/r/example/comments/abc123/flood_alerts/',
  title: 'Flood alerts always arrive late on our street',
  quote: 'By the time the county alert came, the water was already in the garage.',
  date: '2026-04-12',
  summary: 'Residents get alerts after flooding starts because gauges report hourly.',
  who: 'Ground-floor renters on low streets',
  situation: 'Flash flooding after heavy rain',
  workaround: 'A neighbour posts river photos in a group chat',
  recurrence: 4,
  verified: null,
}

export const insiderEvidence: EvidenceItem = {
  ...validEvidence,
  id: 'E-insider-001',
  lens: 'insider',
  sourceType: 'user',
  url: null,
  title: 'Volunteer group coordinates by WhatsApp',
  quote: 'We coordinate in a WhatsApp group.',
  date: null,
  workaround: null,
  recurrence: null,
}

export const validCandidate: ProblemCandidate = {
  id: 'C-a-01',
  title: 'Flood alerts arrive after the water',
  statement:
    'Ground-floor renters on low streets struggle with late flood alerts because county gauges report hourly; today they watch a neighbour’s photos in a group chat.',
  who: 'Ground-floor renters on low streets',
  currentWorkaround: 'Neighbour posts river photos in a group chat',
  whyUnsolved: 'County alerts are city-wide and tied to an hourly feed.',
  angleNote: 'Block-level alerts from resident readings instead of a city-wide feed.',
  defaultApproach: null,
  evidenceIds: ['E-pain-001'],
  source: { generator: 'A', lens: 'pain', selfReportedTypicality: 0.06 },
  mergedFrom: [],
}

export const validNovelty: NoveltyCheck = {
  candidateId: 'C-a-01',
  similar: [
    {
      url: 'https://github.com/example/floodnet',
      name: 'FloodNet',
      similarity: 0.5,
      whatTheyDoDifferently: 'City-wide sensor network; no resident alerts.',
    },
  ],
  crowdedness: 2,
  gapNote: 'Nobody targets alerts per block from resident readings.',
  sharperAngles: [],
}

export const validFinalist: Finalist = {
  candidateId: 'C-a-01',
  rank: 1,
  recommended: true,
  oneLiner: 'Street-level flood alerts, minutes after the water rises.',
  summary: 'Renters on low streets learn about flash floods too late. Residents text in gauge readings and only the blocks at risk get an alert.',
  who: 'Ground-floor renters on low streets',
  today: 'Watching a neighbour’s photos in a group chat',
  whyUnsolved: 'Alerts are city-wide and hourly.',
  topEvidenceIds: ['E-pain-001', 'E-insider-001'],
  noveltyNote: 'Closest project is city-wide and sends no alerts.',
  crowdedness: 2,
  hackathonFit: [{ criterion: 'Impact', fit: 'Clear victim and minutes saved.' }],
  feasibility: { hoursNeeded: 24, fitsHoursAvailable: true, notes: 'SMS + map + simple scoring.' },
  demoGoldenPath: 'A judge texts a gauge reading, the map turns red and an alert lands on their phone.',
  risks: ['Fake readings need a simple trust rule.'],
  whyThisRank: 'Strongest evidence and lowest crowdedness.',
}

export const validCreateRun: CreateRunRequest = { mode: 'theme', depth: 'quick', inputs: validInputs }

export function validRunMeta(): RunMeta {
  const stage = { status: 'pending' as const, startedAt: null, finishedAt: null, error: null, progress: null }
  return {
    id: '20261127-183205-a1b2c3',
    parentRunId: null,
    twist: null,
    mode: 'theme',
    depth: 'quick',
    status: 'created',
    createdAt: '2026-11-27T18:32:05.000Z',
    updatedAt: '2026-11-27T18:32:05.000Z',
    stages: {
      context: { ...stage },
      searchspace: { ...stage },
      lenses: { ...stage },
      generate: { ...stage },
      dedupe: { ...stage },
      novelty: { ...stage },
      tournament: { ...stage },
      finalize: { ...stage },
    },
    models: { cheap: 'haiku', standard: 'sonnet', strong: 'opus' },
    inputs: validInputs,
    agentCalls: 0,
    ownerId: null,
    contextConfirmed: false,
  finishEarly: false,
    message: null,
    reason: null,
  }
}
