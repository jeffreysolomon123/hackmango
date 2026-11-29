import { useState } from 'react'
import { MessageSquareText } from 'lucide-react'
import {
  Button,
  EmptyState,
  Numeral,
  Page,
  PageHeader,
  PageSkeleton,
  ScoreBar,
  SectionTitle,
  StatusDot,
  Textarea,
} from '../components/ui'
import { cn } from '../lib/cn'
import { useDemoState } from '../lib/demo-state'
import { judgeQuestions, judgeScores } from '../mock/demo'

const LIKELY_TONE = { high: 'warn', medium: 'neutral', low: 'neutral' } as const

const FEEDBACK =
  'Good: you named the mechanism (two readings within 200m before a block turns red). Missing: what happens to a reporter who lies twice. Say it in one sentence, then move on. 22s; aim for 15.'

export default function Judge() {
  const state = useDemoState()
  const [active, setActive] = useState(0)
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [feedback, setFeedback] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState(false)
  const overall = judgeScores.reduce((a, s) => a + (s.score * s.weight) / 100, 0)
  const weakest = [...judgeScores].sort((a, b) => a.score - b.score)[0]

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 06"
        title="Judge Simulator"
        description="Scores the current demo the way the rubric will, then drills you on the questions judges are likely to ask."
        meta={<span>preview: unlocks after Demo & Deck</span>}
      />

      {state === 'loading' ? (
        <div className="mt-8">
          <PageSkeleton />
        </div>
      ) : state === 'empty' ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={MessageSquareText}
            title="Nothing to judge yet"
            description="The simulator needs a demo script. Draft one in Demo & Deck, then come back."
          />
        </div>
      ) : (
        <>
          {/* focal: overall score, then breakdown */}
          <section className="mt-8 grid grid-cols-1 gap-x-12 gap-y-8 border-b border-line pb-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            <div>
              <p className="text-xs text-fg-3">simulated score</p>
              <p className="mt-1">
                <Numeral value={overall} decimals={1} accent />
                <span className="text-lg font-bold text-fg-3"> /10</span>
              </p>
              <p className="mt-3 max-w-[36ch] text-sm text-fg-2">
                Biggest lift: <span className="text-fg">{weakest.criterion.toLowerCase()}</span>. {weakest.note}
              </p>
            </div>
            <ul className="flex flex-col">
              {judgeScores.map((s) => (
                <li key={s.criterion} className="grid grid-cols-1 gap-x-8 gap-y-1 border-b border-line py-3 first:pt-0 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                  <ScoreBar label={s.criterion} hint={`${s.weight}%`} value={s.score} />
                  <p className="self-end text-sm text-fg-2">{s.note}</p>
                </li>
              ))}
            </ul>
          </section>

          {/* questions + practice: split pane */}
          <section className="mt-10 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div>
              <SectionTitle meta={`${Object.keys(feedback).length} of ${judgeQuestions.length} practised`}>Likely questions</SectionTitle>
              <ul className="border-t border-line" role="listbox" aria-label="Questions">
                {judgeQuestions.map((q, i) => (
                  <li key={q.q}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === active}
                      onClick={() => setActive(i)}
                      className={cn(
                        'grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-line px-2 py-3 text-left transition-colors duration-[var(--dur-fast)]',
                        i === active ? 'bg-surface-3' : 'hover:bg-surface-2',
                      )}
                    >
                      <span className="text-sm">{q.q}</span>
                      <span className="flex items-center gap-1.5 text-xs text-fg-3">
                        {feedback[i] && <span className="text-ok">practised</span>}
                        <StatusDot tone={LIKELY_TONE[q.likelihood]} />
                        {q.likelihood}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="min-w-0">
              <SectionTitle meta={judgeQuestions[active].topic}>Practice</SectionTitle>
              <p className="text-lg font-bold tracking-tight">{judgeQuestions[active].q}</p>
              <Textarea
                className="mt-4 min-h-32"
                placeholder="Type the answer you'd give out loud. Aim for 15 seconds."
                value={answers[active] ?? ''}
                onChange={(e) => setAnswers((a) => ({ ...a, [active]: e.target.value }))}
                aria-label="Your answer"
              />
              <div className="mt-3 flex items-center gap-3">
                <Button
                  variant="primary"
                  loading={busy}
                  disabled={!answers[active]?.trim()}
                  onClick={() => {
                    setBusy(true)
                    setTimeout(() => {
                      setBusy(false)
                      setFeedback((f) => ({ ...f, [active]: true }))
                    }, 900)
                  }}
                >
                  Get feedback
                </Button>
                <span className="text-xs text-fg-3">{(answers[active] ?? '').split(/\s+/).filter(Boolean).length} words</span>
              </div>
              {feedback[active] && (
                <div className="mt-6 border-t border-line pt-4">
                  <p className="text-xs text-fg-3">feedback · dummy</p>
                  <p className="mt-1 max-w-[64ch] text-sm text-fg-2">{FEEDBACK}</p>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </Page>
  )
}
