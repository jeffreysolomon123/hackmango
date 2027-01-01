import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, FolderOpen, Plus, RefreshCw, RotateCcw, SearchX } from 'lucide-react'
import { HackathonContext, type RunMeta } from '../../../shared/finder/schemas'
import { AGENT_NAMES, agentFromServer, useShell } from '../../components/shell/shell-context'
import { Button, Callout, EmptyState, Page, PageHeader, PageSkeleton, Select } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { finderApi, readActiveRun, useLiveRun, writeActiveRun } from '../../lib/finder-api'
import { ContextGate } from './ContextGate'
import { FinderIntake } from './FinderIntake'
import { fromRequest, type IntakeDraft } from './intake-draft'
import { runLabel } from './labels'
import { Results } from './Results'
import { RunView } from './RunView'

/** A different project is a different Finder: remount so no state carries over. */
export default function FinderPage() {
  const { folder } = useShell()
  return <FinderView key={folder?.path ?? 'no-project'} />
}

function FinderView() {
  const { folder, projectLoading, openFolderModal, agent, refreshAgent } = useShell()
  const [runs, setRuns] = useState<RunMeta[] | null>(null)
  const [runId, setRunIdState] = useState<string | null>(null)
  const [intake, setIntake] = useState<{ prefill: IntakeDraft | null } | null>(null)
  const [error, setError] = useState('')
  const live = useLiveRun(intake ? null : runId)

  const setRunId = useCallback(
    (id: string | null) => {
      setRunIdState(id)
      if (folder) writeActiveRun(folder.path, id)
    },
    [folder],
  )

  const loadRuns = useCallback(async () => {
    try {
      const { runs } = await finderApi.list()
      setRuns(runs)
      return runs
    } catch (e) {
      setError(errorMessage(e))
      setRuns([])
      return []
    }
  }, [])

  // On open: restore the remembered run, else the latest, else show the intake.
  useEffect(() => {
    if (!folder) return
    let cancelled = false
    finderApi
      .list()
      .then(({ runs: list }) => {
        if (cancelled) return
        setRuns(list)
        const remembered = readActiveRun(folder.path)
        const pick = list.find((r) => r.id === remembered) ?? list.find((r) => r.status !== 'created') ?? null
        setRunIdState(pick?.id ?? null)
        if (!pick) setIntake({ prefill: null })
      })
      .catch((e) => {
        if (cancelled) return
        setError(errorMessage(e))
        setRuns([])
      })
    return () => {
      cancelled = true
    }
  }, [folder])

  // Keep the run list's statuses fresh when the open run changes status.
  const status = live.state?.run.status
  useEffect(() => {
    if (!status) return
    let cancelled = false
    finderApi
      .list()
      .then((r) => !cancelled && setRuns(r.runs))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [status])

  const agentReady = !agent || agent.mock || (agent.installed && agent.loggedIn !== false)
  const run = live.state?.run
  const act = async (fn: () => Promise<unknown>) => {
    setError('')
    try {
      await fn()
      await live.refresh()
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const restart = (r: RunMeta) => setIntake({ prefill: fromRequest({ mode: r.mode, depth: r.depth, inputs: r.inputs }) })

  const header = (
    <PageHeader
      title="Idea"
      description="Find an idea that holds up: backed by real evidence, checked against what already exists, and judged head to head."
      actions={
        folder &&
        runs &&
        runs.length > 0 && (
          <>
            <Select
              selectSize="sm"
              aria-label="Run"
              className="w-80"
              value={intake ? '' : (runId ?? '')}
              onChange={(e) => {
                setIntake(null)
                setRunId(e.target.value || null)
              }}
              options={[...(intake ? [{ value: '', label: 'New run…' }] : []), ...runs.filter((r) => r.status !== 'created').map((r) => ({ value: r.id, label: runLabel(r) }))]}
            />
            {!intake && (
              <Button size="sm" icon={Plus} onClick={() => setIntake({ prefill: run ? fromRequest({ mode: run.mode, depth: run.depth, inputs: run.inputs }) : null })}>
                New run
              </Button>
            )}
          </>
        )
      }
    />
  )

  if (!folder)
    return (
      <Page>
        {header}
        {!projectLoading && (
          <div className="mt-8 max-w-[720px]">
            <EmptyState
              icon={FolderOpen}
              title="Open a project folder first"
              description="The Finder saves every run inside the project's .hackmango folder, so you can close HackMango and pick up where you left off."
              action={
                <Button variant="primary" size="sm" icon={FolderOpen} onClick={openFolderModal}>
                  Open folder
                </Button>
              }
            />
          </div>
        )}
      </Page>
    )

  return (
    <Page>
      {header}

      {!agentReady && agent && (
        <div className="mt-6">
          <Callout
            tone="err"
            icon={AlertTriangle}
            title={`${AGENT_NAMES[agentFromServer(agent.name)]} is ${!agent.installed ? 'not installed' : 'not logged in'}`}
            action={
              <Button size="sm" icon={RefreshCw} onClick={refreshAgent}>
                Check again
              </Button>
            }
          >
            {agent.message} You can still look at past runs.
          </Callout>
        </div>
      )}

      {error && (
        <p className="mt-4 text-sm text-err" role="alert">
          {error}
        </p>
      )}

      {intake ? (
        <FinderIntake
          key={folder.path}
          projectPath={folder.path}
          prefill={intake.prefill}
          agentReady={agentReady}
          isMock={!!agent?.mock}
          onCancel={runId ? () => setIntake(null) : undefined}
          onStarted={(id) => {
            setIntake(null)
            setRunId(id)
            void loadRuns()
          }}
        />
      ) : !run ? (
        <div className="mt-8">{live.error ? <p className="text-sm text-err">{live.error}</p> : <PageSkeleton rows={6} />}</div>
      ) : (
        <RunBody
          run={run}
          outputs={live.state!.outputs}
          events={live.events}
          onAct={act}
          onRestart={() => restart(run)}
          onRun={(id) => {
            setRunId(id)
            void loadRuns()
          }}
          refresh={live.refresh}
        />
      )}
    </Page>
  )
}

function RunBody({
  run,
  outputs,
  events,
  onAct,
  onRestart,
  onRun,
  refresh,
}: {
  run: RunMeta
  outputs: Record<string, unknown>
  events: ReturnType<typeof useLiveRun>['events']
  onAct: (fn: () => Promise<unknown>) => Promise<void>
  onRestart: () => void
  onRun: (id: string) => void
  refresh: () => Promise<void>
}) {
  const { agent } = useShell()
  const cancel = () => onAct(() => finderApi.cancel(run.id))
  const finish = () => onAct(() => finderApi.finish(run.id))
  const hasEvidence = Object.entries(outputs).some(([k, v]) => k.startsWith('03-lens-') && !!(v as { items?: unknown[] } | null)?.items?.length)

  if (run.status === 'created')
    return (
      <div className="mt-8 max-w-[720px]">
        <EmptyState
          icon={RotateCcw}
          title="This run never started"
          description="It was created but not started, perhaps because the server stopped. Start it now or set up a new one."
          action={
            <>
              <Button variant="primary" size="sm" onClick={() => onAct(() => finderApi.start(run.id))}>
                Start it
              </Button>
              <Button variant="ghost" size="sm" onClick={onRestart}>
                New run
              </Button>
            </>
          }
        />
      </div>
    )

  if (run.status === 'waiting') {
    const parsed = HackathonContext.safeParse(outputs['01-context.json'])
    if (!parsed.success) return <PageSkeleton rows={4} />
    return <ContextGate key={run.id} runId={run.id} parsed={parsed.data} onConfirmed={refresh} onCancel={cancel} />
  }

  if (run.status === 'done') return <Results key={run.id} run={run} outputs={outputs} onRun={onRun} />

  // Zero results / weak evidence: explain and suggest broadening.
  if (run.status === 'failed' && (run.reason === 'zero_results' || run.reason === 'weak_evidence'))
    return (
      <>
        <div className="mt-8 max-w-[720px]">
          <EmptyState
            icon={SearchX}
            title={run.reason === 'weak_evidence' ? 'Not enough evidence to go on' : 'No problem survived the checks'}
            description={`${run.message ?? ''} Broadening usually helps: a wider theme, more interests, or more detail in your insider access (it is the evidence no one else has).`}
            action={
              <Button variant="primary" size="sm" onClick={onRestart}>
                Adjust and run again
              </Button>
            }
          />
        </div>
        <RunView run={run} events={events} onCancel={cancel} onFinish={finish} />
      </>
    )

  const resumable = run.status === 'interrupted' || run.status === 'cancelled' || run.status === 'failed'
  return (
    <>
      {resumable && (
        <div className="mt-8">
          <Callout
            tone={run.status === 'failed' ? 'err' : 'warn'}
            icon={AlertTriangle}
            title={
              run.status === 'failed'
                ? 'A stage failed'
                : run.status === 'cancelled'
                  ? 'Run cancelled'
                  : run.reason === 'quota'
                    ? 'Paused: usage limit reached'
                    : run.reason === 'auth'
                      ? `Paused: ${agent ? AGENT_NAMES[agentFromServer(agent.name)] : 'your agent'} is logged out`
                      : 'Run interrupted'
            }
            action={
              <div className="flex gap-2">
                <Button size="sm" variant="primary" icon={RotateCcw} onClick={() => onAct(() => finderApi.resume(run.id))}>
                  {run.status === 'failed' ? 'Retry stage' : 'Resume'}
                </Button>
                {hasEvidence && (
                  <Button size="sm" onClick={finish}>
                    Show results so far
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={onRestart}>
                  Restart
                </Button>
              </div>
            }
          >
            {run.message ?? 'Resume continues where it stopped; finished steps are not repeated.'}
          </Callout>
        </div>
      )}
      <RunView run={run} events={events} onCancel={cancel} onFinish={finish} />
    </>
  )
}
