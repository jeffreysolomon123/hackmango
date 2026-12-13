// Mock answer for the deck step (MOCK_AGENT=1): a deck built from the strategy in the
// prompt, so the demo deck reads like it belongs to the chosen problem.

import type { MockResponder } from '../agents/mock.ts'
import type { BlueprintStrategy } from '../../shared/blueprint/schemas.ts'
import type { DeckDraft } from '../../shared/deck/schemas.ts'

function block<T>(prompt: string, tag: string): T | null {
  const m = new RegExp(`<${tag}>\\s*([\\s\\S]*?)\\s*</${tag}>`).exec(prompt)
  if (!m) return null
  try {
    return JSON.parse(m[1]) as T
  } catch {
    return null
  }
}

const deck: MockResponder = ({ prompt }) => {
  const s = block<BlueprintStrategy>(prompt, 'strategy')
  const p = block<{ demoGoldenPath: string | null; currentWorkaround: string }>(prompt, 'problem')
  const plan = block<{ stack: { choice: string }[]; milestones: { demoable: string }[] }>(prompt, 'plan')
  const name = s?.productName ?? 'The product'
  const must: string[] = (s?.features ?? []).filter((f) => f.priority === 'must').map((f) => f.name)
  const out: DeckDraft = {
    title: name,
    tagline: s?.pitch ?? 'One line about what it does.',
    limitSec: 180,
    theme: 'midnight',
    slides: [
      { layout: 'title', kicker: null, title: name, body: s?.pitch ?? null, stat: null, points: [], notes: `Hi, we are the team behind ${name}.`, seconds: 15 },
      { layout: 'statement', kicker: 'The problem', title: s?.targetUser.moment ?? 'The moment it goes wrong.', body: p?.currentWorkaround ?? null, stat: null, points: [], notes: `This is who it happens to: ${s?.targetUser.who ?? 'our user'}.`, seconds: 20 },
      { layout: 'media', kicker: 'The solution', title: `${name} in one screen`, body: s?.pitch ?? null, stat: null, points: [], notes: 'Here is what we built.', seconds: 15 },
      { layout: 'statement', kicker: 'The insight', title: s?.coreInsight ?? 'Why the usual approach fails.', body: null, stat: null, points: [], notes: 'Everyone else starts from the wrong end. We start here.', seconds: 20 },
      {
        layout: 'demo',
        kicker: 'Live demo',
        title: p?.demoGoldenPath ?? 'Watch it work.',
        body: null,
        stat: null,
        points: (plan?.milestones ?? []).slice(0, 4).map((m) => m.demoable),
        notes: 'Let me show you. Everything you see is running live.',
        seconds: 60,
      },
      { layout: 'steps', kicker: 'How it works', title: 'Three parts, one loop', body: null, stat: null, points: (plan?.stack ?? []).slice(0, 3).map((x, i) => `${['Capture', 'Decide', 'Deliver'][i]}: ${x.choice}`), notes: 'Under the hood it is small on purpose.', seconds: 20 },
      { layout: 'compare', kicker: 'Why it is different', title: 'What people use today falls short', body: null, stat: null, points: [`${p?.currentWorkaround ?? 'Spreadsheets'} | ${must[0] ?? 'One message'}`, 'Hours of back and forth | An answer in seconds'], notes: 'Today people make do. We remove the workaround.', seconds: 15 },
      { layout: 'close', kicker: null, title: s?.winningAngle ?? 'Try it now.', body: null, stat: null, points: ['Live demo link', 'Team'], notes: 'Thank you. We would love your questions.', seconds: 15 },
    ],
  }
  return out
}

type PromptDeck = { slides: { id: string; texts: { elementId: string; text: string }[] }[] }

/** Deck chat: questions get an answer; "theme" switches to paper; any other change rebuilds the first slide's title. */
const chat: MockResponder = ({ prompt }) => {
  const msg = /<latest_message>\s*([\s\S]*?)\s*<\/latest_message>/.exec(prompt)?.[1]?.trim() ?? ''
  const current = block<PromptDeck>(prompt, 'current_deck')
  if (/^(why|what|how|is|are|can|could|should|does|do)\b/i.test(msg) || !current)
    return { reply: 'The deck leads with the problem and spends most of its time on the live demo, which is where judges decide. Ask me to change anything and I will draft it.', edit: null }
  if (/theme|colou?r|light/i.test(msg))
    return { reply: 'Switched to a light theme. Apply it to see.', edit: { summary: 'Use the Paper theme', changes: ['Theme: Paper'], title: null, limitSec: null, theme: 'paper', slides: null } }
  const [first, ...rest] = current.slides
  const heading = first.texts[0]
  return {
    reply: 'Here is a sharper opening, plus a slide for it at the end.',
    edit: {
      summary: 'Sharper opening and a new closing ask',
      changes: ['Reworded the title slide', 'Added a closing ask'],
      title: null,
      limitSec: null,
      theme: null,
      slides: [
        { op: 'reword', id: first.id, texts: heading ? [{ elementId: heading.elementId, text: `${heading.text}, now` }] : [], notes: null, seconds: null },
        ...rest.map((s) => ({ op: 'keep', id: s.id })),
        { op: 'rebuild', id: null, layout: 'close', kicker: 'The ask', title: msg.slice(0, 60) || 'Try it today', body: null, stat: null, points: [], notes: 'Thank you.', seconds: 10 },
      ],
    },
  }
}

export const deckResponders: Record<string, MockResponder> = { deck, 'deck:chat': chat }
