// Input-aware answers for the mock agent, so MOCK_AGENT runs behave like a
// real pipeline: list/own modes use the user's own text, dedupe really merges,
// judges rule on the pairs they are shown, finalize writes up what it is given.
// Everything is deterministic (hash-based), so tests are stable.

import type { MockResponder } from '../agents/mock.ts'

/** The JSON inside <tag> … </tag> in a prompt, or null. */
function block<T>(prompt: string, tag: string): T | null {
  const m = new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`).exec(prompt)
  if (!m) return null
  try {
    return JSON.parse(m[1]) as T
  } catch {
    return null
  }
}
const text = (prompt: string, tag: string) => new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`).exec(prompt)?.[1]?.trim() ?? null

const hash = (s: string) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7)
const words = (s: string) => s.toLowerCase().match(/[a-z]{5,}/g) ?? []
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const firstWords = (s: string, n: number) => s.split(/\s+/).slice(0, n).join(' ').replace(/[.,;:]$/, '')

type Ev = { id: string; workaround?: string | null }
type Cand = {
  id: string
  title: string
  statement: string
  who: string
  currentWorkaround: string
  evidenceIds: string[]
  source: { generator: string }
  selfReportedTypicality?: number
}

function candidate(id: string, gen: string, title: string, statement: string, who: string, angle: string, evidenceIds: string[], typicality: number, defaultApproach: string | null) {
  return {
    id,
    title,
    statement,
    who,
    currentWorkaround: 'A shared spreadsheet and a group chat',
    whyUnsolved: 'Existing tools are built for the general case, not this situation.',
    angleNote: angle,
    defaultApproach,
    evidenceIds,
    source: { generator: gen, lens: 'mock', selfReportedTypicality: typicality },
  }
}

const searchspace: MockResponder = ({ prompt }) => {
  if (prompt.includes('Mode "list"')) {
    const ctx = block<{ providedProblemStatements: { title: string; text: string }[] }>(prompt, 'context')
    return {
      subAreas: (ctx?.providedProblemStatements ?? []).map((s) => ({
        name: s.title,
        rationale: firstWords(s.text, 20),
        complaintKeywords: words(s.text).slice(0, 4),
        defaultApproach: `A generic dashboard for ${s.title.toLowerCase()}`,
      })),
    }
  }
  if (prompt.includes('Mode "own"')) {
    const own = text(prompt, 'own_problem') ?? 'the user problem'
    return {
      subAreas: [
        { name: firstWords(own, 8), rationale: 'The problem as the user describes it.', complaintKeywords: words(own).slice(0, 4), defaultApproach: null },
        { name: 'The same pain for small teams', rationale: 'Adjacent context with fewer resources.', complaintKeywords: words(own).slice(0, 2), defaultApproach: null },
        { name: 'The same pain during a crisis', rationale: 'Adjacent context with time pressure.', complaintKeywords: words(own).slice(1, 3), defaultApproach: null },
        { name: 'The people downstream of it', rationale: 'Who suffers when it goes wrong.', complaintKeywords: words(own).slice(2, 4), defaultApproach: null },
      ],
    }
  }
  return undefined // theme/open: use the fixture
}

const generate: MockResponder = ({ prompt, part }) => {
  const evidence = block<Ev[]>(prompt, 'evidence') ?? []
  const ids = (i: number) => [evidence[i % Math.max(1, evidence.length)]?.id, evidence[(i + 1) % Math.max(1, evidence.length)]?.id].filter(Boolean) as string[]
  if (prompt.includes('Mode "list"')) {
    const statements = block<{ id: string; title: string; text: string }[]>(prompt, 'statements') ?? []
    const angles = ['for the people it hurts first', 'without an app: by text message', 'as a two-minute daily habit']
    return {
      generator: part,
      candidates: statements.flatMap((s, si) =>
        angles.slice(0, 2).map((a, ai) =>
          candidate(`C-${part}-${si}${ai}`, part, `${firstWords(s.title, 5)}, ${a}`.slice(0, 60), `${s.text} Angle: ${a}.`, 'People named in the statement', `Takes "${s.title}" ${a}, unlike the default dashboard.`, ids(si + ai + hash(part)), 0.05 + 0.02 * ai, `A generic dashboard for ${s.title.toLowerCase()}`),
        ),
      ).slice(0, 6),
    }
  }
  if (prompt.includes('Mode "own"')) {
    const own = text(prompt, 'own_problem') ?? 'the problem'
    const core = firstWords(own, 6)
    const variants = [
      ['Sharpened', `${core}, for the first week only`],
      ['Wedge', `${core}, for one team of five`],
      ['Wedge', `${core}, by text message`],
      ['Sharpened', `${core}, measured in minutes lost`],
      ['Pivot', `The people downstream of: ${core}`],
      ['Pivot', `${core} during a crisis`],
    ]
    return {
      generator: part,
      candidates: variants.map(([kind, t], i) =>
        candidate(`C-${part}-${i}`, part, titleCase(t).slice(0, 60), `${own} (${kind.toLowerCase()} version: ${t}.)`, 'The user and people like them', `${kind}: ${t}.`, ids(i + hash(part)), 0.04 + 0.02 * (i % 3), null),
      ),
    }
  }
  return undefined // theme/open: per-generator fixture
}

const dedupe: MockResponder = ({ prompt }) => {
  const cands = block<Cand[]>(prompt, 'candidates') ?? []
  const cap = Number(/Keep at most (\d+)/.exec(prompt)?.[1] ?? 12)
  const groups = new Map<string, Cand[]>()
  for (const c of cands) {
    const key = [...new Set(words(c.title))].sort().join(' ') || c.id
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  return {
    candidates: [...groups.values()]
      .map((g) => ({ ...g[0], mergedFrom: g.slice(1).map((x) => x.id) }))
      .slice(0, cap),
  }
}

const novelty: MockResponder = ({ prompt }) => {
  const c = block<Cand>(prompt, 'candidate')
  if (!c) return undefined
  const crowd = [1, 2, 2, 2, 3, 3, 3, 4, 4, 5][hash(c.title) % 10]
  return {
    candidateId: c.id,
    similar: [
      { url: 'https://github.com/example-org/floodnet', name: 'FloodNet', similarity: 0.2 + (hash(c.id) % 5) / 10, whatTheyDoDifferently: 'Data platform; no direct help for this person.' },
      { url: 'https://devpost.com/software/example-flood-dashboard', name: 'RiverWatch (hackathon 2024)', similarity: 0.3, whatTheyDoDifferently: 'Dashboard only; nobody is notified.' },
    ],
    crowdedness: crowd,
    gapNote: crowd >= 4 ? 'Several tools already cover the obvious version.' : 'Nothing found that closes the loop for this person.',
    sharperAngles: crowd === 4 ? ['Only for people without smartphones, by plain SMS', 'Only the first hour after the event'] : [],
  }
}

type Info = { title: string; evidence: Ev[]; novelty: { crowdedness: number } | null }
const strength = (i: Info) =>
  i.evidence.reduce((a, e) => a + (e.workaround ? 1 : 0.5), 0) + (6 - (i.novelty?.crowdedness ?? 3)) + (hash(i.title) % 7) / 10

const judge: MockResponder = ({ prompt, tag }) => {
  const pairs = block<{ pairId: string; A: Info; B: Info }[]>(prompt, 'pairs') ?? []
  return {
    judgments: pairs.map((p) => {
      const a = strength(p.A)
      const b = strength(p.B)
      // Close calls fall to position A: run in both orders, that disagreement becomes a tie.
      const winner = a > b + 1 ? 'A' : b > a + 1 ? 'B' : 'A'
      const w = winner === 'A' ? p.A : p.B
      const uncited = hash(p.pairId + tag) % 13 === 0 // occasionally forget to cite: must be rejected
      return {
        pairId: p.pairId,
        winner,
        confidence: Math.min(0.95, 0.5 + Math.abs(a - b) / 10),
        reasons: [`${w.title}: stronger evidence with a described workaround.`, 'Lower crowdedness.'],
        citedEvidenceIds: uncited ? [] : w.evidence.slice(0, 2).map((e) => e.id),
      }
    }),
  }
}

const finalize: MockResponder = ({ prompt }) => {
  const list = block<{ rank: number; candidate: Cand & { whyUnsolved: string; angleNote: string }; novelty: { crowdedness: number; gapNote: string } | null }[]>(prompt, 'finalists') ?? []
  const own = prompt.includes('mode "own"')
  return {
    finalists: list.map((f, i) => ({
      candidateId: f.candidate.id,
      rank: i + 1,
      recommended: i === 0,
      oneLiner: f.candidate.title,
      summary: `${f.candidate.who} lose time to this every week. A focused tool that ${f.candidate.angleNote.charAt(0).toLowerCase() + f.candidate.angleNote.slice(1).replace(/\.$/, '')}.`,
      who: f.candidate.who,
      today: f.candidate.currentWorkaround,
      whyUnsolved: f.candidate.whyUnsolved,
      topEvidenceIds: f.candidate.evidenceIds.slice(0, 3),
      noveltyNote: f.novelty?.gapNote ?? 'Not checked.',
      crowdedness: f.novelty?.crowdedness ?? 3,
      hackathonFit: [{ criterion: 'Impact', fit: `Directly helps ${f.candidate.who.toLowerCase()}.` }],
      feasibility: { hoursNeeded: 16 + i * 3, fitsHoursAvailable: true, notes: 'One input channel, one rule, one view.' },
      demoGoldenPath: `A judge sends one message as ${f.candidate.who.toLowerCase()} and sees the result update live within seconds.`,
      risks: ['Live demo depends on network at the venue.'],
      whyThisRank: i === 0 ? 'Highest rating with the strongest evidence.' : 'Strong, but weaker evidence than the recommendation.',
    })),
    viability: own ? 'real' : null,
    sharpenedStatement: own && list[0] ? list[0].candidate.statement : null,
    wedgeAngles: own ? ['Start with one team for one week', 'Text-message only, no app'] : [],
  }
}

/** Problem chat: answers about the top candidate; asks to change something get one reworked proposal. */
const chat: MockResponder = ({ prompt }) => {
  const cands = block<{ id: string; title: string; statement: string; who: string; currentWorkaround: string; angleNote: string }[]>(prompt, 'candidates') ?? []
  const fins = block<{ candidateId: string }[]>(prompt, 'finalists') ?? []
  const msg = text(prompt, 'latest_message') ?? ''
  const base = cands.find((c) => c.id === fins[0]?.candidateId) ?? cands[0]
  if (!base) return { reply: 'I could not find any problems in this run to talk about.', proposals: [] }
  const wantsChange = /\b(change|alter|rework|narrow|tweak|make it|more|less|combine|instead|version|pivot)\b/i.test(msg)
  const reply = wantsChange
    ? `Here is a reworked take on "${base.title}" that leans into what you asked: "${firstWords(msg, 14)}". It keeps the same users and evidence, but narrows the build to one flow you can demo end to end.`
    : `Good question. For "${base.title}", the strongest angle is the gap in today's workaround: ${firstWords(base.currentWorkaround, 18)}. Start from one user, one moment, and make the demo show that moment getting fixed.`
  const proposals = wantsChange
    ? [
        {
          baseCandidateId: base.id,
          title: `${firstWords(base.title, 6)}, narrowed`,
          oneLiner: firstWords(`${base.who} lose time because ${base.currentWorkaround}`, 15),
          summary: `A narrower take on ${base.title.toLowerCase()} for ${firstWords(base.who, 8)}. One flow, built end to end.`,
          statement: `${base.statement} This version focuses on a single moment: ${firstWords(msg, 20)}.`,
          who: base.who,
          currentWorkaround: base.currentWorkaround,
          angleNote: `Narrowed in chat: ${firstWords(msg, 20)}.`,
          demoGoldenPath: `Open the app as one of ${firstWords(base.who, 6)}, hit the problem moment, and watch it get resolved in under a minute.`,
          whatChanged: `Narrows the original to one moment, following "${firstWords(msg, 10)}".`,
        },
      ]
    : []
  return { reply, proposals }
}

export const mockResponders: Record<string, MockResponder> = { searchspace, generate, dedupe, novelty, judge, finalize, chat }
