import { useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, ArrowRight, Code2, Hammer, ListChecks, ScrollText, Pause, Play, type LucideIcon } from 'lucide-react'
import { problemKeyOf, type Milestone } from '../../shared/blueprint/schemas'
import type { BuildState } from '../../shared/build/schemas'
import { agentForModel, useShell } from '../components/shell/shell-context'
import { Button, Callout, EmptyState, Page, PageHeader, PageSkeleton, Select, Checkbox } from '../components/ui'
import { useRemembered } from '../lib/remembered'
import { useBlueprint } from '../lib/blueprint-api'
import { useBuild } from '../lib/build-api'
import { models } from '../mock/workspace'
import { cn } from '../lib/cn'
import { formatDuration, useTicker } from '../lib/finder-api'
import { Feed } from './build/Feed'
import { Progress } from './build/Progress'
import { PlanPane } from './build/PlanPane'
import { Workbench } from './build/Workbench'

/** Build: the coding agent works through the blueprint's plan in the project folder, task by task. */
export default function Build() {
  const { selected, folder } = useShell()
  const bp = useBlueprint(!!selected && !!folder, selected ? problemKeyOf(selected) : '')

  const d = bp.data
  const ready = d && !d.stale && d.state?.status === 'done' && d.strategy && d.plan

  if (!ready || !folder)
    return (
      <Page>
        <PageHeader title="Build" description="Mango builds the project from the blueprint, one task at a time, while you watch and steer." />
        {bp.loading ? (
          <div className="mt-8">
            <PageSkeleton rows={4} />
          </div>
        ) : (
          <div className="mt-8 flex max-w-[720px] flex-col gap-4">
            {bp.error && (
              <Callout tone="err" icon={AlertTriangle} title="Could not load the blueprint">
                {bp.error}
              </Callout>
            )}
            <EmptyState
              icon={Hammer}
              title="No blueprint to build from yet"
              description="The build follows the blueprint's milestones and tasks. Draft the blueprint first, then come back here."
              action={
                <Link to="/blueprint" className="btn btn-primary btn-sm">
                  Open the Blueprint
                </Link>
              }
            />
          </div>
        )}
      </Page>
    )

  // A redrafted blueprint is a new plan, so the workspace starts over with it.
  const key = `${d.state!.problemKey}@${d.state!.finishedAt}`
  return <Workspace key={key} buildKey={key} productName={d.strategy!.productName} milestones={d.plan!.milestones} setup={d.plan!.setup} project={folder} />
}

function Workspace({ buildKey, productName, milestones, setup, project }: { buildKey: string; productName: string; milestones: Milestone[]; setup: string[]; project: { name: string; path: string } }) {
  const build = useBuild(true, buildKey, milestones)
  const { state, view } = build
  const tasks = milestones.flatMap((m) => m.tasks)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true)
    setActionError(null)
    try {
      await fn()
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Claude models are a choice for this build; Codex and Antigravity switch the agent, as everywhere else.
  const { model: shellModel, setModel: setShellModel, agentStatus } = useShell()
  const [picked, setPicked] = useState<string | null>(null)
  const onClaude = agentForModel(shellModel) === 'claude'
  const model = onClaude ? (picked ?? state?.model ?? build.defaultModel) : shellModel
  const pickModel = (m: string) => {
    if (agentForModel(m) !== agentForModel(shellModel)) setShellModel(m)
    if (agentForModel(m) === 'claude') setPicked(m)
  }
  const picker = <ModelPicker value={model} onChange={pickModel} disabled={busy || build.loading || state?.status === 'running'} />
  const [stopsPicked, setStops] = useState<boolean | null>(null)
  const stops = stopsPicked ?? state?.stops ?? true
  // While the server is switching agents, a start could still run on the old one.
  const switching = agentStatus === 'checking'

  const start = run(() => build.start(onClaude ? model : null, stops))
  const pause = run(build.pause)
  const problem = actionError ?? build.error
  // The plan and the code/terminal are secondary: closed until you open them.
  const [planOpen, setPlanOpen] = useRemembered('hackmango.build.plan')
  const [logOpen, setLogOpen] = useRemembered('hackmango.build.log')
  const [codeOpen, setCodeOpen] = useRemembered('hackmango.build.code')

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <TopBar
        productName={productName}
        state={state}
        taskIds={tasks.map((t) => t.id)}
        busy={busy || build.loading}
        startDisabled={switching}
        picker={state && picker}
        onStart={start}
        onPause={pause}
        toggles={
          <>
            <PaneToggle icon={ListChecks} label="Plan" open={planOpen} onClick={() => setPlanOpen((o) => !o)} />
            <PaneToggle icon={ScrollText} label="Live log" open={logOpen} onClick={() => setLogOpen((o) => !o)} />
            <PaneToggle icon={Code2} label="Code" open={codeOpen} onClick={() => setCodeOpen((o) => !o)} />
          </>
        }
      />
      {problem && (
        <p className="flex shrink-0 items-center gap-2 border-b border-line bg-err-dim px-4 py-2 text-sm text-err" role="alert">
          <AlertTriangle size={14} strokeWidth={1.75} aria-hidden /> {problem}
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {planOpen && <PlanPane milestones={milestones} state={state} view={view} onOpen={build.open} className="hidden w-72 shrink-0 border-r border-line bg-surface-1 @2xl:flex" />}
        <Feed
          view={view}
          status={state?.status ?? null}
          onOpen={build.open}
          onAsk={build.ask}
          answering={build.answering}
          className="min-w-0 flex-1"
          progress={state && !logOpen ? <Progress {...{ milestones, state, view, answering: build.answering, setup, stops, busy: busy || switching }} onStops={setStops} onContinue={start} /> : undefined}
          idle={
            build.loading ? null : (
              <div className="mx-auto flex h-full max-w-[440px] flex-col items-start justify-center">
                <p className="label">ready</p>
                <h2 className="mt-2 text-xl font-bold tracking-tight text-balance">Build {productName} from the blueprint.</h2>
                <p className="mt-2 text-sm text-fg-2">
                  Mango works through {tasks.length} tasks in {milestones.length} milestones, in order. Each milestone ends with something you can try. You can pause it or
                  send it a message at any point.
                </p>
                <p className="mt-3 text-sm text-fg-2">
                  It writes files and runs commands (installs, tests) in <span className="font-mono text-xs text-fg">{project.path}</span> without asking first.
                </p>
                <Checkbox checked={stops} onChange={setStops} className="mt-4 text-sm">
                  Stop after each milestone so I can review it and try it
                </Checkbox>
                <div className="mt-6 flex flex-wrap items-end gap-3">
                  <div>
                    <p className="mb-1.5 text-xs font-medium text-fg-2">Model</p>
                    {picker}
                  </div>
                  <button type="button" onClick={start} disabled={busy || switching} aria-busy={busy || undefined} className="btn btn-primary h-11 gap-2 px-6">
                    <Play size={16} strokeWidth={2.25} aria-hidden /> Start the build
                  </button>
                </div>
              </div>
            )
          }
        />
        {codeOpen && (
          <Workbench view={view} running={state?.status === 'running'} project={project.name} onOpen={build.open} className="hidden w-[42%] shrink-0 border-l border-line bg-surface-1 @4xl:flex" />
        )}
      </div>
    </div>
  )
}

/** Which model writes the code. Locked while a task runs: pause to change it. */
function ModelPicker({ value, onChange, disabled }: { value: string; onChange: (m: string) => void; disabled: boolean }) {
  const options = models.map((m) => ({ value: m.id, label: m.label }))
  // A model set in config.json that is not one of ours still shows as what it is.
  if (!options.some((o) => o.value === value)) options.unshift({ value, label: value })
  return (
    <Select
      selectSize="sm"
      className="w-28"
      aria-label="Build model"
      title={disabled ? 'Pause the build to change the model' : 'The model that builds the next tasks'}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      options={options}
    />
  )
}

type Shown = BuildState['status'] | 'idle'
const STATUS: Record<Shown, { label: string; dot: string }> = {
  idle: { label: 'Ready', dot: 'bg-fg-3' },
  running: { label: 'Building', dot: 'bg-brand build-live' },
  paused: { label: 'Paused', dot: 'bg-warn' },
  review: { label: 'Your review', dot: 'bg-brand' },
  failed: { label: 'Stopped', dot: 'bg-err' },
  done: { label: 'Built', dot: 'bg-ok' },
}

function TopBar({
  productName,
  state,
  taskIds,
  busy,
  startDisabled,
  picker,
  onStart,
  onPause,
  toggles,
}: {
  toggles: React.ReactNode
  productName: string
  state: BuildState | null
  /** The plan's task ids now (an edit to the blueprint can add or remove tasks). */
  taskIds: string[]
  busy: boolean
  startDisabled: boolean
  /** The model choice; the idle screen shows its own. */
  picker: React.ReactNode
  onStart: () => void
  onPause: () => void
}) {
  const status: Shown = state?.status ?? 'idle'
  const st = STATUS[status]
  const running = status === 'running'
  const now = useTicker(running)
  const total = taskIds.length
  const done = state ? taskIds.filter((id) => state.tasks[id]?.status === 'done').length : 0
  /** Built, but an edit to the blueprint has since added tasks. */
  const moreToDo = status === 'done' && done < total
  const current = state?.currentTask ? state.tasks[state.currentTask] : null
  const elapsed = (state?.spentMs ?? 0) + (running && current?.startedAt ? Math.max(0, now - Date.parse(current.startedAt)) : 0)

  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-surface-1 px-5">
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="shrink-0 text-lg font-bold tracking-tight">Build</h1>
        <span className="hidden min-w-0 truncate text-sm text-fg-2 @2xl:block">{productName}</span>
        <span className="flex h-6 shrink-0 items-center gap-2 rounded-full border border-line px-2.5 text-xs font-medium text-fg-2" role="status">
          <span className={cn('size-1.5 rounded-full', st.dot)} aria-hidden />
          {st.label}
          {status !== 'idle' && status !== 'done' && state?.currentTask && <span className="font-mono text-fg-3">{state.currentTask}</span>}
        </span>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-4">
        <div className="hidden items-center gap-3 @xl:flex" aria-label={`${done} of ${total} tasks done`}>
          <span className="relative block h-1.5 w-20 overflow-hidden rounded-full bg-surface-3" aria-hidden>
            <span className="absolute inset-y-0 left-0 rounded-full bg-brand transition-[width] duration-[var(--dur-slow)]" style={{ width: `${(done / Math.max(1, total)) * 100}%` }} />
          </span>
          <span className="text-xs font-semibold text-fg-2">
            {done}/{total} tasks
          </span>
          <span className="w-16 text-right font-mono text-xs text-fg-3">{formatDuration(elapsed)}</span>
        </div>
        <div className="flex items-center gap-1 border-l border-line pl-3">{toggles}</div>
        {(status !== 'done' || moreToDo) && picker}

        {running ? (
          <Button size="sm" icon={Pause} loading={busy} onClick={onPause}>
            Pause
          </Button>
        ) : status === 'done' && !moreToDo ? (
          <Link to="/demo-deck" className="btn btn-secondary btn-sm">
            Deck <ArrowRight size={14} strokeWidth={1.75} aria-hidden />
          </Link>
        ) : (
          <Button size="sm" variant="primary" icon={Play} loading={busy} disabled={startDisabled} onClick={onStart}>
            {status === 'idle' ? 'Start' : moreToDo ? 'Build new tasks' : status === 'review' ? 'Continue' : 'Resume'}
          </Button>
        )}
      </div>
    </header>
  )
}

function PaneToggle({ icon: Icon, label, open, onClick }: { icon: LucideIcon; label: string; open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={open}
      className={cn(
        'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors duration-[var(--dur-fast)]',
        open ? 'bg-surface-3 text-fg' : 'text-fg-3 hover:bg-surface-2 hover:text-fg',
      )}
    >
      <Icon size={15} strokeWidth={2} aria-hidden />
      {label}
    </button>
  )
}
