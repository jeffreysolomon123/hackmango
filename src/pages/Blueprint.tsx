import { Link } from 'react-router'
import { AlertTriangle, Compass } from 'lucide-react'
import { problemKeyOf } from '../../shared/blueprint/schemas'
import { useShell } from '../components/shell/shell-context'
import { Callout, EmptyState, Page, PageHeader, PageSkeleton } from '../components/ui'
import { useBlueprint } from '../lib/blueprint-api'
import { BlueprintChat } from './blueprint/BlueprintChat'
import { BlueprintView } from './blueprint/BlueprintView'
import { DraftingView, StartPanel, StoppedNotice } from './blueprint/Drafting'
import { ProblemBrief } from './blueprint/ProblemBrief'

/** Blueprint: strategy and build plan for the problem chosen in the Finder. */
export default function Blueprint() {
  const { selected, folder } = useShell()
  const bp = useBlueprint(!!selected && !!folder, selected ? problemKeyOf(selected) : '')
  const state = bp.data && !bp.data.stale ? bp.data.state : null
  const done = state?.status === 'done' && bp.data?.strategy && bp.data.plan

  return (
    <Page>
      {/* A finished blueprint has its own header (the product); before that, the page explains itself. */}
      {!done && (
        <PageHeader
          title="Plan"
          description="Turns the problem you chose into a ready-to-build plan: how you win, what you build and what you skip, split into tasks for your coding agent."
        />
      )}
      {!selected ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={Compass}
            title="No problem chosen yet"
            description="Pick an idea first. It lands here with its evidence and your hackathon details."
            action={
              <Link to="/finder" className="btn btn-primary btn-sm">
                Find an idea
              </Link>
            }
          />
        </div>
      ) : bp.loading ? (
        <div className="mt-8">
          <PageSkeleton rows={5} />
        </div>
      ) : done ? (
        <>
          <BlueprintView selected={selected} strategy={bp.data!.strategy!} plan={bp.data!.plan!} briefPath={bp.data!.briefPath} onRedraft={() => bp.start(true)} />
          {/* Keyed by problem, so switching problems opens that blueprint's own conversation. */}
          <BlueprintChat key={problemKeyOf(selected)} productName={bp.data!.strategy!.productName} onBlueprintChanged={() => void bp.reload()} />
        </>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)]">
          <div className="flex min-w-0 flex-col gap-8">
            {bp.error && (
              <Callout tone="err" icon={AlertTriangle} title="Could not load the blueprint">
                {bp.error}
              </Callout>
            )}
            {state && ['failed', 'cancelled', 'interrupted'].includes(state.status) && (
              <StoppedNotice state={state} onContinue={() => bp.start(false)} onRestart={() => bp.start(true)} />
            )}
            {state?.status === 'running' ? <DraftingView state={state} onCancel={bp.cancel} /> : <ProblemBrief selected={selected} />}
          </div>
          {/* Stays pinned in view while the brief on the left scrolls (main is the scroll container). */}
          <aside className="flex flex-col gap-6 self-start lg:sticky lg:top-8">
            {state?.status === 'running' ? (
              <ProblemSummary selected={selected} />
            ) : (
              !(state && ['failed', 'cancelled', 'interrupted'].includes(state.status)) && (
                <StartPanel onStart={() => bp.start(false)} hours={selected.profile.hoursAvailable} />
              )
            )}
            <Link to="/finder" className="text-sm text-fg-2 underline decoration-line-strong underline-offset-4 hover:text-fg">
              Back to the Finder results
            </Link>
          </aside>
        </div>
      )}
    </Page>
  )
}

function ProblemSummary({ selected }: { selected: NonNullable<ReturnType<typeof useShell>['selected']> }) {
  return (
    <div>
      <p className="text-xs text-fg-3">planning for</p>
      <p className="mt-1 text-base font-medium">{selected.finalist?.oneLiner ?? selected.candidate.title}</p>
      <p className="mt-1 text-sm text-fg-2">{selected.candidate.who}</p>
    </div>
  )
}
