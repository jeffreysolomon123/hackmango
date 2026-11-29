import { Link } from 'react-router'
import { AlertTriangle, Compass } from 'lucide-react'
import { problemKeyOf } from '../../shared/blueprint/schemas'
import { useShell } from '../components/shell/shell-context'
import { Callout, EmptyState, Page, PageHeader, PageSkeleton } from '../components/ui'
import { useBlueprint } from '../lib/blueprint-api'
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
      <PageHeader
        eyebrow="pipeline · 03"
        title="Blueprint"
        description="How you win with the problem you chose, and the build plan your coding agent will follow."
      />
      {!selected ? (
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={Compass}
            title="No problem chosen yet"
            description="Run the Finder and choose one of its finalists. It lands here with its evidence, novelty check and your hackathon details."
            action={
              <Link to="/finder" className="btn btn-primary btn-sm">
                Open the Finder
              </Link>
            }
          />
        </div>
      ) : bp.loading ? (
        <div className="mt-8">
          <PageSkeleton rows={5} />
        </div>
      ) : done ? (
        <BlueprintView selected={selected} strategy={bp.data!.strategy!} plan={bp.data!.plan!} briefPath={bp.data!.briefPath} onRedraft={() => bp.start(true)} />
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
          <aside className="flex flex-col gap-6">
            {state?.status === 'running' ? (
              <ProblemSummary selected={selected} />
            ) : (
              !(state && ['failed', 'cancelled', 'interrupted'].includes(state.status)) && (
                <StartPanel onStart={() => bp.start(false)} stale={!!bp.data?.stale} hours={selected.profile.hoursAvailable} />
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
