// Server-side clean-up of agent output. The model proposes; the server decides
// what is valid (ids, citations, quote length) before anything is written.

import type { EvidenceItem, HackathonContext, LensName, ProblemCandidate, RunInputs } from '../../shared/finder/schemas.ts'
import type { Verdict } from './verify.ts'

export const MAX_QUOTE_WORDS = 25

export function trimQuote(q: string) {
  const words = q.trim().split(/\s+/)
  return words.length <= MAX_QUOTE_WORDS ? q.trim() : words.slice(0, MAX_QUOTE_WORDS).join(' ') + '…'
}

/**
 * Lens items: force the lens, give stable unique ids (E-pain-001; second pass
 * continues at 101), require a URL except for insider items, de-duplicate URLs,
 * cap quotes at 25 words.
 */
export function normalizeEvidence(items: EvidenceItem[], lens: LensName, pass: number): EvidenceItem[] {
  const seen = new Set<string>()
  const out: EvidenceItem[] = []
  for (const it of items) {
    const insider = lens === 'insider'
    if (!insider && !it.url) continue
    if (it.url && seen.has(it.url)) continue
    if (it.url) seen.add(it.url)
    out.push({
      ...it,
      id: `E-${lens}-${String((pass - 1) * 100 + out.length + 1).padStart(3, '0')}`,
      lens,
      sourceType: insider ? 'user' : it.sourceType,
      url: insider ? null : it.url,
      quote: trimQuote(it.quote),
      verified: null,
    })
  }
  return out
}

/** Applies URL verdicts: drops dead or unrelated pages (false), keeps blocked ones (null). */
export function applyVerdicts(items: EvidenceItem[], verdicts: Map<string, Verdict>): { kept: EvidenceItem[]; dropped: number } {
  const kept: EvidenceItem[] = []
  for (const it of items) {
    if (!it.url) {
      kept.push(it)
      continue
    }
    const v = verdicts.has(it.url) ? verdicts.get(it.url)! : null
    if (v === false) continue
    kept.push({ ...it, verified: v })
  }
  return { kept, dropped: items.length - kept.length }
}

/**
 * Generator output: unique ids per generator, the generator name forced, and
 * citations limited to evidence that exists. Candidates citing nothing valid
 * are dropped (spec: no evidence, no candidate).
 */
export function sanitizeCandidates(cands: ProblemCandidate[], generator: string, validIds: Set<string>) {
  const kept: ProblemCandidate[] = []
  let dropped = 0
  for (const c of cands) {
    const evidenceIds = [...new Set(c.evidenceIds.filter((id) => validIds.has(id)))]
    if (!evidenceIds.length) {
      dropped++
      continue
    }
    kept.push({
      ...c,
      id: `C-${generator}-${String(kept.length + 1).padStart(2, '0')}`,
      evidenceIds,
      source: { ...c.source, generator },
      mergedFrom: [],
    })
  }
  return { kept, dropped }
}

/** Splits a pasted list of problem statements (list mode) into statements. */
export function parseStatementList(text: string): HackathonContext['providedProblemStatements'] {
  const clean = text.replace(/\r\n/g, '\n').trim()
  if (!clean) return []
  // Blank-line-separated paragraphs if there are any, otherwise one per line.
  const chunks = /\n\s*\n/.test(clean) ? clean.split(/\n\s*\n/) : clean.split('\n')
  return chunks
    .map((c) => c.replace(/^\s*(?:\d+[.)]|[-*•]|PS\s*\d+[:.)-]?)\s*/i, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((text, i) => ({ id: `S${i + 1}`, title: text.split(' ').slice(0, 8).join(' ').replace(/[.:;,]$/, ''), text }))
}

/** Context when there is no URL and no pasted text (spec stage 1: "create a minimal context"). */
export function minimalContext(inputs: RunInputs): HackathonContext {
  return {
    name: 'Untitled hackathon',
    platform: null,
    url: null,
    deadline: null,
    theme: inputs.theme?.trim() || null,
    providedProblemStatements: inputs.statementList ? parseStatementList(inputs.statementList) : [],
    judgingCriteria: [],
    sponsors: [],
    submissionRequirements: [],
    prizes: [],
    teamLimits: null,
    missingFields: ['name', 'deadline', 'judging criteria', 'sponsors', 'submission requirements'],
    confidence: 0,
  }
}

/**
 * Seeding score before the tournament: evidence with a workaround counts most,
 * dead links nothing; less crowded is better. Self-reported typicality is
 * deliberately ignored (spec §10).
 */
export function seedScore(c: ProblemCandidate, evidence: Map<string, EvidenceItem>, crowdedness: number) {
  let strength = 0
  for (const id of c.evidenceIds) {
    const e = evidence.get(id)
    if (!e || e.verified === false) continue
    strength += e.workaround ? 1 : 0.5
  }
  return Math.min(strength, 4) + (6 - crowdedness) * 0.5
}
