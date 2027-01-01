// End-to-end runs through the real HTTP API with the mock agent (spec §11).

import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FinalistsOutput,
  SelectedProblem,
  STAGE_IDS,
  type CreateRunRequest,
  type RunMeta,
  type RunStatus,
} from '../../shared/finder/schemas.ts'
import { validCreateRun, validInputs, validProfile } from '../../shared/finder/schemas.fixtures.ts'
import { MockAdapter, type MockOptions } from '../agents/mock.ts'
import { FINDER_TOOLS } from '../agents/types.ts'
import { readEvents } from '../storage/events.ts'
import { eventsFile, readRun, runDir, stagesDir, writeRun } from '../storage/runs.ts'
import { startServer, tempDir } from '../test-utils.ts'
import { mockResponders } from './mock-responders.ts'

const quick = (req: Omit<Partial<CreateRunRequest>, 'inputs'> & { inputs?: Partial<CreateRunRequest['inputs']> }): CreateRunRequest => ({
  ...validCreateRun,
  ...req,
  depth: 'quick',
  inputs: { ...validInputs, ...req.inputs },
})

async function setup(mock: MockOptions = {}, home?: string) {
  const adapter = new MockAdapter({ delayMs: [0, 0], responders: mockResponders, ...mock })
  const s = await startServer({ agent: { adapter }, homeDir: home })
  const projectPath = join(s.home, 'proj')
  await mkdir(projectPath, { recursive: true })
  const open = await s.call('POST', '/api/project/open', { path: projectPath })
  return { ...s, adapter, root: open.body.project.path as string }
}

async function waitFor(s: Awaited<ReturnType<typeof setup>>, id: string, statuses: RunStatus[], timeoutMs = 20_000): Promise<RunMeta> {
  const until = Date.now() + timeoutMs
  for (;;) {
    const res = await s.call('GET', `/api/finder/runs/${id}`)
    if (statuses.includes(res.body.run.status)) return res.body.run
    if (Date.now() > until) throw new Error(`Run ${id} stuck in ${res.body.run.status}: ${res.body.run.message ?? ''}`)
    await new Promise((r) => setTimeout(r, 25))
  }
}

async function runToEnd(s: Awaited<ReturnType<typeof setup>>, req: CreateRunRequest) {
  const created = await s.call('POST', '/api/finder/runs', req)
  expect(created.status).toBe(201)
  const id = created.body.runId as string
  expect((await s.call('POST', `/api/finder/runs/${id}/start`, {})).status).toBe(200)
  let run = await waitFor(s, id, ['waiting', 'done', 'failed', 'interrupted'])
  if (run.status === 'waiting') {
    const got = await s.call('GET', `/api/finder/runs/${id}`)
    const ctx = got.body.outputs['01-context.json']
    expect((await s.call('POST', `/api/finder/runs/${id}/confirm-context`, { hackathonContext: { ...ctx, name: 'Edited by the user' } })).status).toBe(200)
    run = await waitFor(s, id, ['done', 'failed', 'interrupted'])
  }
  return { id, run }
}

async function finalists(root: string, id: string) {
  return FinalistsOutput.parse(JSON.parse(await readFile(join(stagesDir(root, id), '08-finalists.json'), 'utf8')))
}

async function expectHandoff(s: Awaited<ReturnType<typeof setup>>, id: string) {
  const fin = await finalists(s.root, id)
  const rec = fin.finalists.find((f) => f.recommended)!
  const res = await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: rec.candidateId })
  expect(res.status).toBe(200)
  const file = SelectedProblem.parse(JSON.parse(await readFile(join(s.root, '.hackmango', 'selected-problem.json'), 'utf8')))
  expect(file.candidate.id).toBe(rec.candidateId)
  expect(file.evidence.length).toBeGreaterThan(0)
  expect(file.evidence.map((e) => e.id).sort()).toEqual([...file.candidate.evidenceIds].sort().filter((x) => file.evidence.some((e) => e.id === x)))
  return file
}

describe('end to end on the mock agent, all four modes', () => {
  it('theme: stops at the context gate, uses the corrected context, ends with 1 recommended + 2 alternatives', async () => {
    const s = await setup()
    const { id, run } = await runToEnd(s, quick({ mode: 'theme' }))
    expect(run.status, run.message ?? '').toBe('done')
    const fin = await finalists(s.root, id)
    expect(fin.finalists).toHaveLength(3)
    expect(fin.finalists.filter((f) => f.recommended)).toHaveLength(1)
    expect(fin.finalists.map((f) => f.rank)).toEqual([1, 2, 3])
    // Diversity: three different clusters.
    expect(new Set(fin.finalists.map((f) => f.candidateId.replace(/-s$/, ''))).size).toBe(3)
    const handoff = await expectHandoff(s, id)
    expect(handoff.hackathon.name).toBe('Edited by the user') // the confirmed context, not the parsed one
    expect(JSON.parse(await readFile(join(s.root, '.hackmango', 'hackathon.json'), 'utf8')).name).toBe('Edited by the user')
    expect(JSON.parse(await readFile(join(s.root, '.hackmango', 'profile.json'), 'utf8')).teamSize).toBe(3)
  })

  it('open: no URL means no gate, and finishes', async () => {
    const s = await setup()
    const { id, run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null, theme: null } }))
    expect(run.status, run.message ?? '').toBe('done')
    expect(run.stages.context.status).toBe('skipped')
    expect((await finalists(s.root, id)).finalists).toHaveLength(3)
    await expectHandoff(s, id)
  })

  it('list: candidates come from the pasted statements, each with a default approach', async () => {
    const s = await setup()
    const statementList = '1. Food banks cannot share live stock levels\n2. Storm volunteers re-check the same streets\n3. Boil-water notices miss non-English households'
    const { id, run } = await runToEnd(s, quick({ mode: 'list', inputs: { hackathonUrl: null, theme: null, statementList } }))
    expect(run.status, run.message ?? '').toBe('done')
    const ctx = JSON.parse(await readFile(join(stagesDir(s.root, id), '01-context.json'), 'utf8'))
    expect(ctx.providedProblemStatements).toHaveLength(3)
    const gen = JSON.parse(await readFile(join(stagesDir(s.root, id), '04-candidates-A.json'), 'utf8'))
    expect(gen.candidates.every((c: { defaultApproach: string | null }) => c.defaultApproach)).toBe(true)
    expect(gen.candidates[0].statement).toMatch(/Food banks|Storm volunteers|Boil-water/)
    expect((await finalists(s.root, id)).finalists).toHaveLength(3)
    await expectHandoff(s, id)
  })

  it('own: sharpens the user problem and adds a viability verdict and wedges', async () => {
    const s = await setup()
    const ownProblem = 'Our community garden keeps losing track of who watered which beds during heatwaves.'
    const { id, run } = await runToEnd(s, quick({ mode: 'own', inputs: { hackathonUrl: null, theme: null, profile: { ...validProfile, ownProblem } } }))
    expect(run.status, run.message ?? '').toBe('done')
    const fin = await finalists(s.root, id)
    expect(fin.finalists).toHaveLength(3)
    expect(fin.viability).toBe('real')
    expect(fin.sharpenedStatement).toBeTruthy()
    expect(fin.wedgeAngles).toHaveLength(2)
    await expectHandoff(s, id)
  })
})

describe('stage order, events and safety', () => {
  it('stages start in spec order and the gate sits between context and search space', async () => {
    const s = await setup()
    const { id } = await runToEnd(s, quick({ mode: 'theme' }))
    const events = await readEvents(eventsFile(s.root, id))
    const types = events.map((e) => e.event.type)
    const started = events.filter((e) => e.event.type === 'stage_started').map((e) => (e.event as { stage: string }).stage)
    expect(started).toEqual([...STAGE_IDS])
    const gate = types.indexOf('gate_waiting')
    const searchStart = events.findIndex((e) => e.event.type === 'stage_started' && (e.event as { stage: string }).stage === 'searchspace')
    expect(gate).toBeGreaterThan(types.indexOf('stage_done')) // after the context stage finished
    expect(gate).toBeLessThan(searchStart) // and before any further spend
    expect(types.at(-1)).toBe('run_done')
    expect(types).toContain('evidence_found')
    expect(types).toContain('candidate_found')
    expect(types).toContain('agent_call')
    const run = await readRun(s.root, id)
    expect(run!.agentCalls).toBeGreaterThan(10)
  })

  it('no agent call ever gets a tool outside read/web, and prompts never reach the event log', async () => {
    const s = await setup()
    const { id } = await runToEnd(s, quick({ mode: 'theme', inputs: { profile: { ...validProfile, insiderAccess: 'SECRET-INSIDER-PHRASE-123' } } }))
    for (const c of s.adapter.calls) for (const t of c.allowedTools) expect(FINDER_TOOLS as readonly string[]).toContain(t)
    expect(s.adapter.calls.some((c) => c.prompt.includes('SECRET-INSIDER-PHRASE-123'))).toBe(true) // it reached the agent…
    expect(await readFile(eventsFile(s.root, id), 'utf8')).not.toContain('SECRET-INSIDER-PHRASE-123') // …but not the log
  })

  it('the tournament rejects uncited judgments and records ties from order disagreements', async () => {
    const s = await setup()
    const { id } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    const t = JSON.parse(await readFile(join(stagesDir(s.root, id), '07-tournament.json'), 'utf8'))
    expect(t.rounds).toHaveLength(2) // quick = 2 rounds
    const outcomes = t.rounds.flatMap((r: { outcomes: { result: string }[] }) => r.outcomes.map((o) => o.result))
    expect(outcomes).toContain('tie')
    for (const r of t.rounds) for (const j of r.judgments) expect(j.citedEvidenceIds.length).toBeGreaterThan(0)
  })
})

describe('interrupt, cancel and resume', () => {
  it('a quota error pauses the run as interrupted; resume finishes without redoing finished lenses', async () => {
    const s = await setup({ script: { 'generate:B': ['quota'] } })
    const { id, run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run).toMatchObject({ status: 'interrupted', reason: 'quota' })
    expect(run.message).toMatch(/usage limit/)
    expect(run.stages.generate.status).toBe('interrupted')
    const lensCalls = s.adapter.calls.filter((c) => c.tag.startsWith('lens:')).length

    expect((await s.call('POST', `/api/finder/runs/${id}/resume`, {})).status).toBe(200)
    const after = await waitFor(s, id, ['done', 'failed', 'interrupted'])
    expect(after.status, after.message ?? '').toBe('done')
    expect(s.adapter.calls.filter((c) => c.tag.startsWith('lens:')).length).toBe(lensCalls)
  })

  it('cancel kills the running call, leaves the run resumable, and resume completes it', async () => {
    const s = await setup({ script: { 'lens:pain': ['hang'] } })
    const id = (await s.call('POST', '/api/finder/runs', quick({ mode: 'open', inputs: { hackathonUrl: null } }))).body.runId
    await s.call('POST', `/api/finder/runs/${id}/start`, {})
    const until = Date.now() + 10_000
    while (!s.adapter.calls.some((c) => c.tag === 'lens:pain') && Date.now() < until) await new Promise((r) => setTimeout(r, 20))

    const res = await s.call('POST', `/api/finder/runs/${id}/cancel`, {})
    expect(res.body.run.status).toBe('cancelled')
    expect(res.body.run.stages.lenses.status).toBe('interrupted')
    expect((await readEvents(eventsFile(s.root, id))).map((e) => e.event.type)).toContain('run_cancelled')

    await s.call('POST', `/api/finder/runs/${id}/resume`, {})
    const done = await waitFor(s, id, ['done', 'failed', 'interrupted'])
    expect(done.status, done.message ?? '').toBe('done')
    expect(s.adapter.calls.filter((c) => c.tag === 'lens:pain')).toHaveLength(2)
    expect(s.adapter.calls.filter((c) => c.tag === 'lens:saturation')).toHaveLength(1) // its file was kept
  })

  it('after a server restart a mid-flight run becomes interrupted, and resume skips finished stages', async () => {
    const home = await tempDir('hackmate-home-')
    // First server: run until the context and search space are done, then fake a crash mid-lenses.
    const first = await setup({ script: { 'lens:pain': ['quota'] } }, home)
    const { id } = await runToEnd(first, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    const meta = (await readRun(first.root, id))!
    meta.status = 'running'
    meta.ownerId = 'a-server-that-died'
    meta.stages.lenses.status = 'running'
    await writeRun(first.root, meta)

    // Second server on the same folders: opening the project detects the orphan.
    const second = await setup({}, home)
    const reopened = await readRun(second.root, id)
    expect(reopened).toMatchObject({ status: 'interrupted' })
    expect(reopened!.stages.lenses.status).toBe('interrupted')
    expect((await readEvents(eventsFile(second.root, id))).map((e) => e.event.type)).toContain('run_interrupted')

    await second.call('POST', `/api/finder/runs/${id}/resume`, {})
    const done = await waitFor(second, id, ['done', 'failed', 'interrupted'])
    expect(done.status, done.message ?? '').toBe('done')
    expect(second.adapter.calls.some((c) => c.tag === 'searchspace')).toBe(false) // already done before the "crash"
    expect(second.adapter.calls.filter((c) => c.tag.startsWith('lens:')).map((c) => c.tag)).toEqual(['lens:pain'])
  })

  it('a stage whose output never validates fails with the raw output saved; resume retries it', async () => {
    const s = await setup({ script: { dedupe: ['invalid-schema', 'invalid-schema'] } })
    const { id, run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run).toMatchObject({ status: 'failed', reason: 'stage_failed' })
    expect(run.stages.dedupe.status).toBe('failed')
    expect((await readdir(stagesDir(s.root, id))).some((f) => f.endsWith('.raw.txt'))).toBe(true)
    await s.call('POST', `/api/finder/runs/${id}/resume`, {})
    expect((await waitFor(s, id, ['done', 'failed'])).status).toBe('done')
  })
})

describe('finish early', () => {
  /** Starts a run, waits for a call that hangs, and asks for results. */
  async function finishDuring(script: MockOptions['script'], hanging: string, ready: (files: string[]) => boolean) {
    const s = await setup({ script })
    const id = (await s.call('POST', '/api/finder/runs', quick({ mode: 'open', inputs: { hackathonUrl: null } }))).body.runId as string
    await s.call('POST', `/api/finder/runs/${id}/start`, {})
    const until = Date.now() + 10_000
    const files = () => readdir(stagesDir(s.root, id)).catch(() => [] as string[])
    while (!(s.adapter.calls.some((c) => c.tag.startsWith(hanging)) && ready(await files())) && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
    const res = await s.call('POST', `/api/finder/runs/${id}/finish`, {})
    expect(res.status).toBe(200)
    const run = await waitFor(s, id, ['done', 'failed', 'interrupted', 'cancelled'])
    expect(run.status, run.message ?? '').toBe('done')
    const nov = JSON.parse(await readFile(join(stagesDir(s.root, id), '06-novelty.json'), 'utf8'))
    return { s, id, run, nov, fin: await finalists(s.root, id) }
  }

  it('during the evidence search: uses the evidence found, says nothing was checked, and can be chosen', async () => {
    const { s, id, nov, fin } = await finishDuring({ 'lens:saturation': ['hang'] }, 'lens:saturation', (f) => f.includes('03-lens-pain.json'))
    expect(s.adapter.calls.filter((c) => c.tag.startsWith('generate:'))).toHaveLength(1)
    expect(s.adapter.calls.some((c) => /^(novelty|judge|dedupe)/.test(c.tag))).toBe(false)
    expect(nov.checks).toEqual([])
    expect(fin.finalists.length).toBeGreaterThan(0)
    expect(fin.finalists.every((f) => /Not checked/.test(f.noveltyNote))).toBe(true)
    await expectHandoff(s, id)
  })

  it('during the novelty checks: a checked idea is the top pick', async () => {
    const { s, fin, nov } = await finishDuring({ 'novelty:C-A-02': ['hang'], 'novelty:C-A-03': ['hang'], 'novelty:C-B-01': ['hang'] }, 'novelty:', (f) => f.some((x) => /^06-novelty-C/.test(x)))
    expect(s.adapter.calls.some((c) => c.tag.startsWith('judge:'))).toBe(false)
    if (nov.checks.length) expect(nov.checks.map((c: { candidateId: string }) => c.candidateId)).toContain(fin.finalists[0].candidateId)
  })

  it('during the tournament: a half-judged round is thrown away', async () => {
    const { s, id, run } = await finishDuring({ 'judge:R1:target-user:AB': ['hang'] }, 'judge:R1:target-user:AB', () => true)
    expect(run.stages.tournament.status).toBe('skipped')
    expect(JSON.parse(await readFile(join(stagesDir(s.root, id), '07-tournament.json'), 'utf8')).rounds).toEqual([])
  })

  it('after the usage limit stopped the run, results still come without the agent', async () => {
    const s = await setup({ script: { novelty: ['quota'], finalize: ['quota'] } })
    const { id, run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run).toMatchObject({ status: 'interrupted', reason: 'quota' })
    expect((await s.call('POST', `/api/finder/runs/${id}/finish`, {})).status).toBe(200)
    const after = await waitFor(s, id, ['done', 'failed', 'interrupted'])
    expect(after.status, after.message ?? '').toBe('done')
    const fin = await finalists(s.root, id)
    expect(fin.finalists.length).toBeGreaterThan(0)
    expect(fin.finalists[0].feasibility.hoursNeeded).toBe(0)
    await expectHandoff(s, id)
  })

  it('refuses when nothing was found yet', async () => {
    const s = await setup({ script: { searchspace: ['quota'] } })
    const { id } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect((await s.call('POST', `/api/finder/runs/${id}/finish`, {})).status).toBe(409)
  })
})

describe('honest failure states', () => {
  it('every lens weak → stops with a clear "not enough evidence" message', async () => {
    const s = await setup({ responders: { ...mockResponders, lens: ({ part }) => ({ lens: part.split('-')[0], items: [] }) } })
    const { run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run).toMatchObject({ status: 'failed', reason: 'weak_evidence' })
    expect(run.message).toMatch(/Not enough evidence/)
  })

  it('every candidate saturated with no sharper angle → zero results, explained', async () => {
    const s = await setup({
      responders: {
        ...mockResponders,
        novelty: ({ part }) => ({ candidateId: part, similar: [], crowdedness: 5, gapNote: 'Crowded.', sharperAngles: [] }),
      },
    })
    const { run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run).toMatchObject({ status: 'failed', reason: 'zero_results' })
    expect(run.message).toMatch(/crowded/)
  })

  it('a saturated candidate with sharper angles is replaced by a variant, never kept silently', async () => {
    const s = await setup({
      responders: {
        ...mockResponders,
        novelty: ({ part }) => ({ candidateId: part, similar: [], crowdedness: 4, gapNote: 'Busy space.', sharperAngles: ['Only for night-shift workers'] }),
      },
    })
    const { id, run } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect(run.status, run.message ?? '').toBe('done')
    const nov = JSON.parse(await readFile(join(stagesDir(s.root, id), '06-novelty.json'), 'utf8'))
    expect(nov.variants.length).toBeGreaterThan(0)
    expect(nov.candidates.every((c: { id: string }) => c.id.endsWith('-s'))).toBe(true)
    expect(nov.candidates[0].angleNote).toBe('Only for night-shift workers')
  })
})

describe('problem chat', () => {
  async function waitForChat(s: Awaited<ReturnType<typeof setup>>, id: string, timeoutMs = 10_000) {
    const until = Date.now() + timeoutMs
    for (;;) {
      const res = await s.call('GET', `/api/finder/runs/${id}/chat`)
      if (res.body.chat.status !== 'thinking') return res.body.chat
      if (Date.now() > until) throw new Error('chat stuck in thinking')
      await new Promise((r) => setTimeout(r, 25))
    }
  }

  it('answers with the run as context, saves the conversation, and its proposals can be chosen', async () => {
    const s = await setup()
    const { id } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect((await s.call('GET', `/api/finder/runs/${id}/chat`)).body.chat).toMatchObject({ status: 'idle', messages: [] })

    const sent = await s.call('POST', `/api/finder/runs/${id}/chat`, { message: 'What is the strongest angle here?' })
    expect(sent.status).toBe(202)
    expect(sent.body.chat.status).toBe('thinking')
    let chat = await waitForChat(s, id)
    expect(chat.status).toBe('idle')
    expect(chat.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant'])
    expect(chat.messages[1].proposals).toEqual([])
    const call = s.adapter.calls.find((c) => c.tag === 'chat')!
    expect(call.allowedTools).toEqual(['WebSearch', 'WebFetch'])
    expect(call.prompt).toContain('<candidates>')
    expect(call.prompt).toContain('(this is the first message)')

    await s.call('POST', `/api/finder/runs/${id}/chat`, { message: 'Can you narrow it to one city instead?' })
    chat = await waitForChat(s, id)
    expect(chat.messages).toHaveLength(4)
    expect(s.adapter.calls.filter((c) => c.tag === 'chat').at(-1)!.prompt).toContain('What is the strongest angle here?') // history goes back in
    const proposal = chat.messages[3].proposals[0]
    expect(proposal.id).toMatch(/^P-[0-9a-f]{6}$/)

    // persisted on disk, so it survives a reload or restart
    const saved = JSON.parse(await readFile(join(runDir(s.root, id), 'chat.json'), 'utf8'))
    expect(saved.messages).toHaveLength(4)

    const sel = await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: proposal.baseCandidateId, proposalId: proposal.id })
    expect(sel.status).toBe(200)
    expect(sel.body.selected.candidate).toMatchObject({ id: proposal.id, title: proposal.title, statement: proposal.statement })
    expect(sel.body.selected.evidence.length).toBeGreaterThan(0) // the base candidate's evidence carries over
    if (sel.body.selected.finalist) expect(sel.body.selected.finalist).toMatchObject({ candidateId: proposal.id, oneLiner: proposal.oneLiner })

    // a proposal must match its base candidate
    expect((await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: 'C-Z-99', proposalId: proposal.id })).status).toBe(404)
    expect((await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: proposal.baseCandidateId, proposalId: 'P-000000' })).status).toBe(404)

    const cleared = await s.call('POST', `/api/finder/runs/${id}/chat/clear`, {})
    expect(cleared.body.chat.messages).toEqual([])
  })

  it('a failed answer keeps the message for a retry, and refuses to stack another send while thinking', async () => {
    const s = await setup({ script: { chat: ['crash', 'crash'] } })
    const { id } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    await s.call('POST', `/api/finder/runs/${id}/chat`, { message: 'Is this too crowded?' })
    let chat = await waitForChat(s, id)
    expect(chat.status).toBe('failed')
    expect(chat.error).toBeTruthy()
    expect(chat.messages.map((m: { role: string }) => m.role)).toEqual(['user'])

    expect((await s.call('POST', `/api/finder/runs/${id}/chat/retry`, {})).status).toBe(202)
    chat = await waitForChat(s, id)
    expect(chat.status).toBe('idle')
    expect(chat.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant'])
    expect((await s.call('POST', `/api/finder/runs/${id}/chat/retry`, {})).status).toBe(409) // nothing left to retry
  })

  it('needs a finished run and a real message', async () => {
    const s = await setup()
    const id = (await s.call('POST', '/api/finder/runs', quick({ mode: 'open', inputs: { hackathonUrl: null } }))).body.runId
    expect((await s.call('POST', `/api/finder/runs/${id}/chat`, { message: 'hello' })).status).toBe(409)
    expect((await s.call('POST', `/api/finder/runs/${id}/chat`, { message: '   ' })).status).toBe(400)
  })
})

describe('selection', () => {
  it('refuses a candidate that is not in the run', async () => {
    const s = await setup()
    const { id } = await runToEnd(s, quick({ mode: 'open', inputs: { hackathonUrl: null } }))
    expect((await s.call('POST', `/api/finder/runs/${id}/select`, { candidateId: 'C-Z-99' })).status).toBe(404)
  })
})
