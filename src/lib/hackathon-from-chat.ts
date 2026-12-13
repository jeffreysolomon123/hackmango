// Hackathon details told to Mango in the Home chat. When Mango has enough, it ends
// its reply with a ```hackathon block of JSON (see server/chat-context.ts). The chat
// shows that as a card, and saving it goes through the same confirm call as the
// Details page, so everything downstream reads it the same way.

import { HackathonContext } from '../../shared/finder/schemas'

const FENCE = /```hackathon[^\n]*\n([\s\S]*?)(```|$)/

export type HackathonDraft = {
  name?: string
  url?: string | null
  deadline?: string | null
  theme?: string | null
  teamLimits?: string | null
  judgingCriteria?: { name: string; weight?: number | null; description?: string | null }[]
  prizes?: { name: string; value?: string | null; sponsor?: string | null }[]
  sponsors?: { name: string; tech?: string[]; prizeTrack?: string | null }[]
  submissionRequirements?: string[]
  problemStatements?: { title: string; text?: string }[]
}

/** The reply without the block, and the draft in it (null when there is none, or it is not complete yet). */
export function splitHackathon(text: string): { text: string; draft: HackathonDraft | null } {
  const m = FENCE.exec(text)
  if (!m) return { text, draft: null }
  const rest = (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim()
  if (!m[2]) return { text: rest, draft: null } // still being revealed
  try {
    const draft = JSON.parse(m[1]) as HackathonDraft
    return { text: rest, draft: draft && typeof draft === 'object' ? draft : null }
  } catch {
    return { text, draft: null }
  }
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])

function cleanUrl(v: unknown) {
  const s = str(v)
  if (!s) return null
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

function cleanDeadline(v: unknown) {
  const s = str(v)
  return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null
}

function platformOf(url: string | null) {
  if (!url) return null
  const host = new URL(url).hostname
  return /devpost/i.test(host) ? 'devpost' : /devfolio/i.test(host) ? 'devfolio' : 'other'
}

/**
 * The draft merged over the details already saved: anything the chat gave replaces
 * that field, the rest is kept. Returns null when the result would not be valid.
 */
export function mergeHackathon(draft: HackathonDraft, current: HackathonContext | null): HackathonContext | null {
  const url = draft.url !== undefined ? cleanUrl(draft.url) : (current?.url ?? null)
  const pick = <T,>(given: T[] | undefined, mapped: T[], keep: T[] | undefined) => (given !== undefined && mapped.length ? mapped : (keep ?? []))

  const judgingCriteria = list<NonNullable<HackathonDraft['judgingCriteria']>[number]>(draft.judgingCriteria)
    .filter((c) => str(c?.name))
    .map((c) => ({ name: str(c.name)!, weight: typeof c.weight === 'number' && Number.isFinite(c.weight) ? c.weight : null, description: str(c.description) }))
  const prizes = list<NonNullable<HackathonDraft['prizes']>[number]>(draft.prizes)
    .filter((p) => str(p?.name))
    .map((p) => ({ name: str(p.name)!, value: str(p.value), sponsor: str(p.sponsor) }))
  const sponsors = list<NonNullable<HackathonDraft['sponsors']>[number]>(draft.sponsors)
    .filter((s) => str(s?.name))
    .map((s) => ({ name: str(s.name)!, tech: list<unknown>(s.tech).map(str).filter((t): t is string => !!t), prizeTrack: str(s.prizeTrack) }))
  const rules = list<unknown>(draft.submissionRequirements).map(str).filter((r): r is string => !!r)
  const statements = list<NonNullable<HackathonDraft['problemStatements']>[number]>(draft.problemStatements)
    .filter((p) => str(p?.title))
    .map((p, i) => ({ id: `PS-${i + 1}`, title: str(p.title)!, text: str(p.text) ?? '' }))

  const merged = {
    name: str(draft.name) ?? current?.name ?? 'Hackathon',
    platform: platformOf(url) ?? current?.platform ?? null,
    url,
    deadline: draft.deadline !== undefined ? cleanDeadline(draft.deadline) : (current?.deadline ?? null),
    theme: draft.theme !== undefined ? str(draft.theme) : (current?.theme ?? null),
    teamLimits: draft.teamLimits !== undefined ? str(draft.teamLimits) : (current?.teamLimits ?? null),
    judgingCriteria: pick(draft.judgingCriteria, judgingCriteria, current?.judgingCriteria),
    prizes: pick(draft.prizes, prizes, current?.prizes),
    sponsors: pick(draft.sponsors, sponsors, current?.sponsors),
    submissionRequirements: pick(draft.submissionRequirements, rules, current?.submissionRequirements),
    providedProblemStatements: pick(draft.problemStatements, statements, current?.providedProblemStatements),
    missingFields: [] as string[],
    confidence: 0.9, // told by the team itself
  }
  merged.missingFields = [
    !merged.deadline && 'deadline',
    !merged.judgingCriteria.length && 'judgingCriteria',
    !merged.theme && 'theme',
    !merged.submissionRequirements.length && 'submissionRequirements',
  ].filter((f): f is string => !!f)

  const ok = HackathonContext.safeParse(merged)
  return ok.success ? ok.data : null
}
