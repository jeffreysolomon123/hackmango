// The hackathon details Mango gathered in the chat, as a card to check and save.
// Saving uses the Details page's own confirm call.

import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, Trophy } from 'lucide-react'
import { useShell } from '../../components/shell/shell-context'
import { Button } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { mergeHackathon, type HackathonDraft } from '../../lib/hackathon-from-chat'
import { intakeApi } from '../../lib/intake-api'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-3 py-2">
      <dt className="text-xs font-semibold text-fg-3">{label}</dt>
      <dd className="min-w-0 text-sm text-fg">{children}</dd>
    </div>
  )
}

const deadlineText = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function HackathonCard({ draft, saved, onSaved }: { draft: HackathonDraft; saved: boolean; onSaved: () => void }) {
  const { progress, refreshProgress } = useShell()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ctx = mergeHackathon(draft, progress.hackathon)
  const updating = !!progress.hackathon && !saved

  if (!ctx)
    return <p className="mt-3 text-sm text-fg-3">These details could not be read. Ask Mango to send them again.</p>

  async function save() {
    setBusy(true)
    setError('')
    try {
      await intakeApi.confirm(ctx!)
      await refreshProgress()
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card mt-4 overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-accent-dim">
          <Trophy size={16} strokeWidth={2} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{ctx.name}</p>
          <p className="text-xs text-fg-3">Hackathon details from this chat</p>
        </div>
      </div>
      <dl className="divide-y divide-line px-4">
        {ctx.deadline && <Row label="Deadline">{deadlineText(ctx.deadline)}</Row>}
        {ctx.theme && <Row label="Theme">{ctx.theme}</Row>}
        {ctx.judgingCriteria.length > 0 && (
          <Row label="Judging">
            {ctx.judgingCriteria.map((c) => (c.weight != null ? `${c.name} (${c.weight}%)` : c.name)).join(' · ')}
          </Row>
        )}
        {ctx.prizes.length > 0 && <Row label="Prizes">{ctx.prizes.map((p) => (p.value ? `${p.name}: ${p.value}` : p.name)).join(' · ')}</Row>}
        {ctx.sponsors.length > 0 && <Row label="Sponsors">{ctx.sponsors.map((s) => s.name).join(', ')}</Row>}
        {ctx.teamLimits && <Row label="Team">{ctx.teamLimits}</Row>}
        {ctx.submissionRequirements.length > 0 && <Row label="To submit">{ctx.submissionRequirements.join(' · ')}</Row>}
        {ctx.url && (
          <Row label="Page">
            <span className="block truncate font-mono text-xs text-fg-2">{ctx.url}</span>
          </Row>
        )}
      </dl>
      <div className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3">
        {saved ? (
          <>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ok-ink">
              <Check size={16} strokeWidth={2.5} aria-hidden /> Saved to Details
            </span>
            <Link to="/intake" className="btn btn-ghost btn-sm ml-auto">
              Open Details <ArrowRight size={14} strokeWidth={2} aria-hidden />
            </Link>
          </>
        ) : (
          <>
            <Button size="sm" variant="primary" icon={Check} loading={busy} onClick={save}>
              {updating ? 'Update Details' : 'Save to Details'}
            </Button>
            <span className="text-xs text-fg-3">{updating ? 'Replaces these fields, keeps the rest.' : 'Every later step works from these.'}</span>
          </>
        )}
        {error && <p className="w-full text-sm text-err">{error}</p>}
      </div>
    </div>
  )
}
