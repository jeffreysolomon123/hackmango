// Mock answers for the Blueprint steps (MOCK_AGENT=1): built from the chosen
// problem in the prompt, so the demo plan reads like it belongs to that problem.

import type { MockResponder } from '../agents/mock.ts'
import type { BlueprintPlan, BlueprintStrategy } from '../../shared/blueprint/schemas.ts'

function block<T>(prompt: string, tag: string): T | null {
  const m = new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`).exec(prompt)
  if (!m) return null
  try {
    return JSON.parse(m[1]) as T
  } catch {
    return null
  }
}

type Problem = { title: string; oneLiner: string | null; who: string; currentWorkaround: string; demoGoldenPath: string | null }
type Hackathon = { name: string; judgingCriteria: { name: string; weight: number | null }[]; sponsors: { name: string; tech: string[] }[] }

const words = (s: string, n: number) => s.split(/\s+/).slice(0, n).join(' ').replace(/[.,;:]$/, '')
const nameFrom = (title: string) => {
  const w = title.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter((x) => x.length > 3)
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
  return w.length ? w.slice(0, 2).map(cap).join('') : 'Relay'
}

const strategy: MockResponder = ({ prompt }) => {
  const p = block<Problem>(prompt, 'problem')
  const h = block<Hackathon>(prompt, 'hackathon')
  const who = p?.who ?? 'The people with this problem'
  const title = p?.title ?? 'The chosen problem'
  const criteria = h?.judgingCriteria.length
    ? h.judgingCriteria
    : [
        { name: 'Impact', weight: null },
        { name: 'Technical depth', weight: null },
        { name: 'Creativity', weight: null },
        { name: 'Presentation', weight: null },
      ]
  const sponsor = h?.sponsors[0]
  const out: BlueprintStrategy = {
    productName: nameFrom(title).slice(0, 40),
    pitch: `${words(who, 6)} get an answer in seconds instead of a spreadsheet and a group chat.`,
    coreInsight: `Most teams will build a dashboard. The pain is in the moment of the decision, so we meet ${who.toLowerCase()} there, with one action instead of a screen of data.`,
    targetUser: { who, moment: 'The five minutes before they would normally open the shared spreadsheet' },
    winningAngle: `${title}, delivered where the work already happens rather than in a new app.`,
    judgingPlan: criteria.map((c, i) => ({
      criterion: c.name,
      weight: c.weight,
      howWeScore: [
        'A real person’s workaround replaced live, with the before and after side by side.',
        'The matching step runs on real data and explains its choice.',
        'The angle nobody else in the room is taking: no dashboard at all.',
        'A three-minute story with one golden path and a fallback recording.',
      ][i % 4],
    })),
    features: [
      { name: 'Capture the request in one message', why: 'It is the first beat of the demo', priority: 'must', hours: 3 },
      { name: 'Match against live availability', why: 'The core of the value', priority: 'must', hours: 5 },
      { name: 'One-tap confirm and notify', why: 'Closes the loop on stage', priority: 'must', hours: 3 },
      { name: 'Seeded realistic data', why: 'The demo must not depend on luck', priority: 'must', hours: 2 },
      { name: 'History view', why: 'Shows the time saved over a week', priority: 'should', hours: 3 },
      { name: 'Explain why a match was picked', why: 'Earns trust and technical points', priority: 'should', hours: 2 },
      { name: 'User accounts and roles', why: 'Not visible in a 3 minute demo', priority: 'cut', hours: 5 },
      { name: 'Mobile app', why: 'A responsive web page is enough to show it', priority: 'cut', hours: 10 },
    ],
    risks: [
      { risk: 'Live data source rate-limits or blocks requests during judging', severity: 'high', mitigation: 'Cache a snapshot and switch to it with one flag' },
      { risk: 'Matching quality looks random on stage', severity: 'medium', mitigation: 'Seed the demo with three hand-checked cases and show the reasoning' },
      { risk: 'Scope creep into accounts and settings', severity: 'medium', mitigation: 'Single demo user; everything else is on the cut list' },
    ],
    sponsorUse: sponsor ? [{ sponsor: sponsor.name, how: `Use ${sponsor.tech[0] ?? sponsor.name} for the matching step, where it is visible in the demo.` }] : [],
  }
  return out
}

const plan: MockResponder = () => {
  const out: BlueprintPlan = {
    stack: [
      { layer: 'frontend', choice: 'React + Vite + Tailwind', purpose: 'User interface', why: 'Fastest path to a polished demo page', sponsor: null },
      { layer: 'backend', choice: 'Node.js + Express', purpose: 'API and matching jobs', why: 'One language across the stack, small API surface', sponsor: null },
      { layer: 'data', choice: 'SQLite via better-sqlite3', purpose: 'Stores requests and matches', why: 'Zero setup, file-based, easy to seed', sponsor: null },
      { layer: 'ai', choice: 'Claude API (claude-sonnet-5-5)', purpose: 'Reads requests, finds matches', why: 'Parses free-text requests into structured matches', sponsor: null },
    ],
    architecture: {
      version: 1,
      template: 'system',
      title: 'System overview',
      subtitle: 'One message in, one confirmed match out.',
      groups: [
        { id: 'client', label: 'Client' },
        { id: 'server', label: 'Server' },
        { id: 'data', label: 'Data' },
      ],
      nodes: [
        { id: 'user', kind: 'user', title: 'Requester', subtitle: 'Sends one message', evidence: [] },
        { id: 'web', kind: 'service', icon: 'brand:react', title: 'Web app', subtitle: 'Request, match, confirm', group: 'client', evidence: [] },
        { id: 'api', kind: 'service', icon: 'lucide:server', title: 'API server', subtitle: 'Validates and routes', group: 'server', evidence: [] },
        { id: 'matcher', kind: 'service', icon: 'lucide:git-merge', title: 'Matcher', subtitle: 'Parses and ranks options', group: 'server', evidence: [] },
        { id: 'db', kind: 'datastore', icon: 'brand:sqlite', title: 'App database', subtitle: 'Requests, matches, history', group: 'data', evidence: [] },
        { id: 'llm', kind: 'external', icon: 'lucide:bot', title: 'LLM API', subtitle: 'Free text to structure', evidence: [] },
        { id: 'notify', kind: 'external', icon: 'lucide:bell', title: 'Notifications', subtitle: 'SMS or email', evidence: [] },
      ],
      links: [
        { from: 'user', to: 'web', label: 'types', style: 'solid', bidirectional: false, route: 'direct' },
        { from: 'web', to: 'api', label: 'HTTPS', style: 'solid', bidirectional: false, route: 'direct' },
        { from: 'api', to: 'matcher', label: 'match', style: 'solid', bidirectional: false, route: 'direct' },
        { from: 'matcher', to: 'llm', label: 'parse', style: 'dashed', bidirectional: false, route: 'direct' },
        { from: 'api', to: 'db', label: 'read/write', style: 'solid', bidirectional: false, route: 'direct' },
        { from: 'api', to: 'notify', label: 'send', style: 'solid', bidirectional: false, route: 'direct' },
      ],
      callouts: [],
      chips: [],
      highlight: 'matcher',
      options: { numbered: true, theme: 'dark', direction: 'LR' },
    },
    dataModel: [
      { entity: 'Request', fields: ['id', 'text', 'parsed (json)', 'createdAt', 'status'], notes: null },
      { entity: 'Option', fields: ['id', 'label', 'availableFrom', 'availableTo', 'tags'], notes: 'Seeded from a CSV for the demo' },
      { entity: 'Match', fields: ['id', 'requestId', 'optionId', 'reason', 'confirmedAt'], notes: null },
    ],
    milestones: [
      {
        id: 'M1',
        name: 'Walking skeleton',
        goal: 'Request in, fake match out, end to end',
        demoable: 'Typing a request shows a hard-coded match on the page',
        tasks: [
          { id: 'T1', title: 'Scaffold web and server', detail: 'Vite React app in web/, Express server in server/ with GET /api/health. One npm run dev starts both.', files: ['package.json', 'web/src/main.tsx', 'server/index.ts'], acceptance: ['npm run dev opens the page', 'GET /api/health returns { ok: true }'], hours: 1, dependsOn: [] },
          { id: 'T2', title: 'Request form and fake match', detail: 'A single text box posts to POST /api/requests; the server returns a fixed match object; the page shows it.', files: ['web/src/App.tsx', 'server/routes/requests.ts'], acceptance: ['Submitting the form renders the match card'], hours: 1.5, dependsOn: ['T1'] },
        ],
      },
      {
        id: 'M2',
        name: 'Real matching',
        goal: 'Parse requests and rank real options',
        demoable: 'A typed request returns the right seeded option with a reason',
        tasks: [
          { id: 'T3', title: 'Database and seed', detail: 'SQLite schema for Request, Option, Match; a seed script loads data/options.csv.', files: ['server/db.ts', 'server/seed.ts', 'data/options.csv'], acceptance: ['npm run seed creates 30 options', 'Tables match the data model'], hours: 1.5, dependsOn: ['T1'] },
          { id: 'T4', title: 'Parse request with the LLM', detail: 'server/matcher/parse.ts sends the request text to the LLM API and validates the JSON with zod. Fallback to a regex parser if the call fails.', files: ['server/matcher/parse.ts'], acceptance: ['Three sample requests parse into the expected fields', 'With no API key the fallback parser is used'], hours: 2.5, dependsOn: ['T2'] },
          { id: 'T5', title: 'Rank options', detail: 'server/matcher/rank.ts scores options against the parsed request and returns the best with a one-line reason.', files: ['server/matcher/rank.ts', 'server/matcher/rank.test.ts'], acceptance: ['Unit tests cover the three demo cases'], hours: 2, dependsOn: ['T3', 'T4'] },
        ],
      },
      {
        id: 'M3',
        name: 'Close the loop',
        goal: 'Confirm a match and notify the other side',
        demoable: 'One tap confirms; a notification arrives',
        tasks: [
          { id: 'T6', title: 'Confirm and notify', detail: 'POST /api/matches/:id/confirm stores confirmedAt and sends a notification through the provider; the page shows the confirmed state.', files: ['server/routes/matches.ts', 'server/notify.ts', 'web/src/MatchCard.tsx'], acceptance: ['Confirming updates the card', 'A notification is logged or delivered'], hours: 2, dependsOn: ['T5'] },
          { id: 'T7', title: 'History view', detail: 'A list of past matches with time saved per match.', files: ['web/src/History.tsx', 'server/routes/history.ts'], acceptance: ['History lists seeded and new matches'], hours: 2, dependsOn: ['T6'] },
        ],
      },
      {
        id: 'M4',
        name: 'Demo hardening',
        goal: 'The golden path works every time',
        demoable: 'The full demo script runs twice in a row without a hitch',
        tasks: [
          { id: 'T8', title: 'Offline fallback and demo seed', detail: 'DEMO_MODE=1 uses cached LLM answers for the three demo requests and resets the database to the demo seed.', files: ['server/demo.ts'], acceptance: ['With the network off, the demo script still works'], hours: 1.5, dependsOn: ['T6'] },
          { id: 'T9', title: 'Polish the golden path', detail: 'Loading states, empty states and copy on the three screens the judges see.', files: ['web/src/App.tsx', 'web/src/MatchCard.tsx'], acceptance: ['No layout shift or spinner longer than 1s on the demo path'], hours: 2, dependsOn: ['T8'] },
        ],
      },
    ],
    fileTree: ['package.json', 'web/', 'web/src/main.tsx', 'web/src/App.tsx', 'web/src/MatchCard.tsx', 'web/src/History.tsx', 'server/', 'server/index.ts', 'server/db.ts', 'server/seed.ts', 'server/notify.ts', 'server/demo.ts', 'server/routes/', 'server/matcher/', 'data/options.csv', '.env.example'],
    setup: ['npm install', 'cp .env.example .env and set LLM_API_KEY and NOTIFY_API_KEY', 'npm run seed', 'npm run dev'],
    agentRules: [
      'Build milestones in order; do not start a milestone until the previous one is demoable.',
      'Keep the golden demo path working after every task.',
      'Never commit secrets; read keys from environment variables only.',
      'Do not add features that are on the cut list or not in this plan.',
      'Every external call has a timeout and a fallback.',
      'Write a short test for any logic the demo depends on.',
    ],
    openQuestions: ['Which notification channel do judges see best on stage: SMS or email?', 'Is there a real dataset we may use, or only the seed?'],
  }
  return out
}

const tagText = (prompt: string, tag: string) => new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`).exec(prompt)?.[1]?.trim() ?? ''

/** Discuss: questions get an answer; a request to change something adds a task for it to the last milestone. */
const chat: MockResponder = ({ prompt }) => {
  const msg = tagText(prompt, 'latest_message')
  const current = block<BlueprintPlan>(prompt, 'current_plan')
  const wantsChange = !/^(why|what|how|is|are|can|could|should|does|do)\b/i.test(msg) && /\b(change|add|remove|cut|drop|swap|replace|rename|make|use|switch|include)\b/i.test(msg)
  if (!wantsChange || !current)
    return {
      reply: `Good question. The plan keeps the golden demo path working from the first milestone, so every later task only adds to something you can already show.

- **Ask me to change anything** (stack, features, milestones, tasks) and I'll draft the edit for you to apply.`,
      edit: null,
    }
  const next = Math.max(0, ...current.milestones.flatMap((m) => m.tasks.map((t) => Number(t.id.slice(1))))) + 1
  const last = current.milestones.at(-1)!
  const title = `Requested: ${words(msg, 6)}`.slice(0, 80)
  const revised: BlueprintPlan = {
    ...current,
    milestones: [
      ...current.milestones.slice(0, -1),
      { ...last, tasks: [...last.tasks, { id: `T${next}`, title, detail: `Do what the team asked in the chat: ${msg}`, files: [], acceptance: ['The team confirms the change works in the demo'], hours: 1, dependsOn: [] }] },
    ],
  }
  return {
    reply: `Done. I've drafted the change below: one new task in **${last.name}**. Apply it and the build and deck will follow.`,
    edit: { summary: `Add a task for: ${words(msg, 8)}`, changes: [`Added T${next} "${title}" to ${last.id} (1h)`], strategy: null, plan: revised },
  }
}

export const blueprintResponders: Record<string, MockResponder> = { 'blueprint:strategy': strategy, 'blueprint:plan': plan, 'blueprint:chat': chat }
