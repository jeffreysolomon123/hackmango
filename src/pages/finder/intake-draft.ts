// The intake form state ("draft") and its conversion to and from a run request.

import type { CreateRunRequest, Depth, FinderMode } from "../../../shared/finder/schemas"

export type IntakeDraft = {
  mode: FinderMode
  depth: Depth
  url: string
  pasted: string
  theme: string
  statementList: string
  ownProblem: string
  hours: string
  teamSize: string
  skills: string
  interests: string
  insider: string
}

export const EMPTY_DRAFT: IntakeDraft = {
  mode: 'theme',
  depth: 'quick',
  url: '',
  pasted: '',
  theme: '',
  statementList: '',
  ownProblem: '',
  hours: '24',
  teamSize: '2',
  skills: '',
  interests: '',
  insider: '',
}

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean)
export const draftKey = (projectPath: string) => `hackmate.finder.draft:${projectPath}`

export function toRequest(d: IntakeDraft) {
  return {
    mode: d.mode,
    depth: d.depth,
    inputs: {
      hackathonUrl: d.url.trim() || null,
      hackathonText: d.pasted.trim() || null,
      theme: d.mode === 'theme' ? d.theme.trim() || null : null,
      statementList: d.mode === 'list' ? d.statementList.trim() || null : null,
      profile: {
        hoursAvailable: Number(d.hours),
        teamSize: Number(d.teamSize),
        skills: list(d.skills),
        interests: list(d.interests),
        insiderAccess: d.insider.trim(),
        ownProblem: d.mode === 'own' ? d.ownProblem.trim() || null : null,
      },
    },
  }
}

export function fromRequest(r: CreateRunRequest): IntakeDraft {
  const p = r.inputs.profile
  return {
    mode: r.mode,
    depth: r.depth,
    url: r.inputs.hackathonUrl ?? '',
    pasted: r.inputs.hackathonText ?? '',
    theme: r.inputs.theme ?? '',
    statementList: r.inputs.statementList ?? '',
    ownProblem: p.ownProblem ?? '',
    hours: String(p.hoursAvailable),
    teamSize: String(p.teamSize),
    skills: p.skills.join(', '),
    interests: p.interests.join(', '),
    insider: p.insiderAccess,
  }
}

export function readDraft(projectPath: string): IntakeDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(projectPath))
    return raw ? { ...EMPTY_DRAFT, ...JSON.parse(raw) } : null
  } catch {
    return null
  }
}
