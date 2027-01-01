import { useState } from 'react'
import type { EvidenceItem, SelectedProblem } from '../../../shared/finder/schemas'
import { SectionTitle } from '../../components/ui'
import { EvidenceDrawer, EvidenceRow } from '../finder/evidence'

/** The chosen problem: statement, who, today, angle, demo, and its evidence. */
export function ProblemBrief({ selected, showEvidence = true }: { selected: SelectedProblem; showEvidence?: boolean }) {
  const [open, setOpen] = useState<EvidenceItem | null>(null)
  const c = selected.candidate
  const f = selected.finalist

  return (
    <div className="min-w-0">
      <p className="text-xs text-fg-3">your problem · {selected.hackathon.name}</p>
      <h2 className="mt-2 text-xl font-black tracking-tight">{f?.oneLiner ?? c.title}</h2>
      <p className="mt-2 max-w-[64ch] text-base text-fg-2">{f?.summary || c.statement}</p>
      <dl className="mt-6 grid grid-cols-[120px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        <dt className="text-fg-3">Who</dt>
        <dd>{c.who}</dd>
        <dt className="text-fg-3">Today</dt>
        <dd>{c.currentWorkaround}</dd>
        <dt className="text-fg-3">Why unsolved</dt>
        <dd>{c.whyUnsolved}</dd>
        <dt className="text-fg-3">Your angle</dt>
        <dd>{c.angleNote}</dd>
        {f && (
          <>
            <dt className="text-fg-3">Demo</dt>
            <dd>{f.demoGoldenPath}</dd>
            <dt className="text-fg-3">Effort</dt>
            <dd>
              {f.feasibility.hoursNeeded > 0 && `about ${f.feasibility.hoursNeeded}h of your ${selected.profile.hoursAvailable}h · `}
              <span className="text-fg-3">{f.feasibility.notes}</span>
            </dd>
          </>
        )}
      </dl>
      {showEvidence && selected.evidence.length > 0 && (
        <section className="mt-8">
          <SectionTitle meta={`${selected.evidence.length} items`}>Evidence</SectionTitle>
          <ul className="border-t border-line">
            {selected.evidence.map((e) => (
              <EvidenceRow key={e.id} item={e} onOpen={setOpen} />
            ))}
          </ul>
        </section>
      )}
      <EvidenceDrawer item={open} onClose={() => setOpen(null)} />
    </div>
  )
}
