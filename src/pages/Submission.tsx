import { useState } from 'react'
import { Check, ClipboardCheck, Copy, X } from 'lucide-react'
import { Button, EmptyState, Page, PageHeader, PageSkeleton, SectionTitle, Textarea } from '../components/ui'
import { cn } from '../lib/cn'
import { useDemoState } from '../lib/demo-state'
import { deadlineLabel } from '../mock/hackathon'
import { checks, drafts } from '../mock/submission'

function Draft({ label, limit, text }: { label: string; limit: number; text: string }) {
  const [value, setValue] = useState(text)
  const [copied, setCopied] = useState(false)
  const over = value.length > limit
  const long = limit > 100
  return (
    <div className="border-b border-line py-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className="flex items-center gap-3">
          <span className={cn('text-xs', over ? 'text-err' : 'text-fg-3')}>
            {value.length} / {limit}
          </span>
          <Button
            size="sm"
            variant="ghost"
            icon={copied ? Check : Copy}
            onClick={() => {
              navigator.clipboard?.writeText(value).catch(() => {})
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </span>
      </div>
      {long ? (
        <Textarea value={value} onChange={(e) => setValue(e.target.value)} invalid={over} rows={4} aria-label={label} />
      ) : (
        <input className="input" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={over || undefined} aria-label={label} />
      )}
    </div>
  )
}

export default function Submission() {
  const state = useDemoState()
  const passing = checks.filter((c) => c.pass).length
  const ready = passing === checks.length

  return (
    <Page>
      <PageHeader
        eyebrow="pipeline · 07"
        title="Submission"
        description="Checks the things that get projects disqualified, and drafts the text the form asks for."
        meta={<span>form closes {deadlineLabel}</span>}
      />

      {state === 'loading' ? (
        <div className="mt-8">
          <PageSkeleton rows={6} />
        </div>
      ) : state === 'empty' ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={ClipboardCheck}
            title="Nothing to check yet"
            description="Checks run against your repo, video and form once there is something to submit. Open a project folder with a git remote to start."
          />
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section className="min-w-0">
            {/* focal: pass count */}
            <p className="text-xs text-fg-3">checks passing</p>
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-display font-black tracking-tight text-accent">{passing}</span>
              <span className="text-lg font-bold text-fg-3">/ {checks.length}</span>
            </p>
            <p className={cn('mt-1 text-sm', ready ? 'text-ok' : 'text-fg-2')}>
              {ready ? 'Ready to submit.' : `${checks.length - passing} to fix before you submit.`}
            </p>

            <ul className="mt-6 border-t border-line">
              {checks.map((c) => (
                <li key={c.name} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-x-3 border-b border-line py-3">
                  {c.pass ? (
                    <Check size={16} strokeWidth={2} className="mt-0.5 text-ok" aria-label="pass" />
                  ) : (
                    <X size={16} strokeWidth={2} className="mt-0.5 text-err" aria-label="fail" />
                  )}
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{c.name}</span>
                    <span className={cn('block text-xs', c.pass ? 'text-fg-3' : 'text-err')}>{c.detail}</span>
                  </span>
                  {!c.pass && c.fix && (
                    <Button size="sm" variant="secondary">
                      {c.fix}
                    </Button>
                  )}
                </li>
              ))}
            </ul>

            <div className="mt-6 flex items-center gap-3">
              <Button variant={ready ? 'primary' : 'secondary'} disabled={!ready}>
                Open submission form
              </Button>
              {!ready && <span className="text-xs text-fg-3">unlocks when every check passes</span>}
            </div>
          </section>

          <section className="min-w-0">
            <SectionTitle meta="edit, then copy into the form">Drafts</SectionTitle>
            <div className="border-t border-line">
              {drafts.map((d) => (
                <Draft key={d.label} {...d} />
              ))}
            </div>
          </section>
        </div>
      )}
    </Page>
  )
}
