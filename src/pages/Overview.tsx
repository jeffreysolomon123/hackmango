// Home: the chat, with the project at a glance above it (name, time left,
// pipeline progress and the one next step).

import { Link } from 'react-router'
import { ArrowRight, FolderOpen } from 'lucide-react'
import { Mark } from '../components/shell/Logo'
import { agentForModel, useShell } from '../components/shell/shell-context'
import { PageSkeleton } from '../components/ui'
import { ChatPanel } from './Chat'
import { cn } from '../lib/cn'
import { useNow } from '../lib/hooks'
import type { Progress } from '../lib/progress'

type NextAction = { step: string; title: string; body: string; cta: string; to: string }

function nextAction(p: Progress, productName: string | null): NextAction {
  const current = p.stages.find((s) => s.status === 'current')?.id
  const build = p.build?.status
  switch (current) {
    case 'intake':
      return {
        step: 'Details',
        title: 'Add your hackathon',
        body: 'Paste the hackathon page. HackMango reads the rules, judging criteria and deadline, so every later step works from them.',
        cta: 'Add hackathon',
        to: '/intake',
      }
    case 'finder':
      return {
        step: 'Idea',
        title: 'Find a problem worth building',
        body: 'Get a top pick and alternatives, each backed by evidence and checked against existing projects.',
        cta: 'Find a problem',
        to: '/finder',
      }
    case 'blueprint':
      return {
        step: 'Plan',
        title: 'Turn your problem into a plan',
        body: 'Draft the blueprint: how you win, what you build and what you skip, split into tasks for Mango to build.',
        cta: 'Draft the blueprint',
        to: '/blueprint',
      }
    case 'build':
      return build === 'running'
        ? {
            step: 'Build',
            title: `Mango is building ${productName ?? 'your project'}`,
            body: 'Watch it work through the plan, task by task, and leave it notes as it goes.',
            cta: 'Watch the build',
            to: '/build',
          }
        : build === 'review'
          ? {
              step: 'Build',
              title: 'A milestone is ready for your review',
              body: `Try ${productName ?? 'your project'} as it is so far, ask for changes, then let Mango carry on.`,
              cta: 'Review it',
              to: '/build',
            }
        : build
          ? {
              step: 'Build',
              title: 'Resume the build',
              body: `${productName ?? 'Your project'} is part way built. Resume and Mango carries on from the next task.`,
              cta: 'Resume',
              to: '/build',
            }
          : {
              step: 'Build',
              title: `Build ${productName ?? 'your project'}`,
              body: 'Mango builds it from the blueprint, one task at a time, in your project folder.',
              cta: 'Start building',
              to: '/build',
            }
    case 'demo-deck':
      return {
        step: 'Deck',
        title: 'Prepare the deck',
        body: 'Draft the pitch deck and the demo script from your blueprint, then edit them until they feel right.',
        cta: 'Draft the deck',
        to: '/demo-deck',
      }
    default:
      return {
        step: 'Ready',
        title: 'Everything is ready to present',
        body: 'Run through the deck and the demo once more before you submit.',
        cta: 'Open the deck',
        to: '/demo-deck',
      }
  }
}

/** "2d 5h" when more than two days are left, "31h 12m" under that. */
function formatLeft(ms: number) {
  const min = Math.max(0, Math.floor(ms / 60_000))
  const h = Math.floor(min / 60)
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`
  return `${h}h ${String(min % 60).padStart(2, '0')}m`
}

function formatDeadline(at: number) {
  return new Date(at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/**
 * Home: the chat, with the project at a glance above it. One compact strip shows
 * the project, time left, progress and the next step; the chat fills the rest.
 */
export default function Overview() {
  const { folder, model, projectLoading, openFolderModal, progressLoaded } = useShell()

  if (projectLoading || (folder && !progressLoaded))
    return (
      <OverviewFrame>
        <PageSkeleton rows={3} />
      </OverviewFrame>
    )

  if (!folder) return <Welcome onOpen={openFolderModal} />

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ProjectStrip />
      <div className="min-h-0 flex-1">
        {/* A new folder or agent starts a new conversation. */}
        <ChatPanel key={`${agentForModel(model)}|${folder.path}`} />
      </div>
    </div>
  )
}

/** The project in one line: name, deadline, progress dots and the one next step. */
function ProjectStrip() {
  const { selected, progress } = useShell()
  const productName = progress.blueprint?.strategy?.productName ?? null
  const projectName = productName ?? selected?.candidate.title ?? 'New project'
  const next = nextAction(progress, productName)

  return (
    <div className="shrink-0 border-b border-line px-6 py-4">
      <div className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-fg-3">
            {progress.hackathon?.name ?? 'Hackathon project'} · <TimeLeft deadline={progress.hackathon?.deadline ?? null} />
          </p>
          <h1 className="mt-0.5 truncate text-lg font-semibold tracking-tight">{projectName}</h1>
        </div>

        <div className="flex items-center gap-3">
          <p className="hidden text-sm text-fg-2 lg:block">
            <span className="text-fg-3">Next:</span> {next.title}
          </p>
          <Link to={next.to} className="btn btn-primary btn-sm">
            {next.cta} <ArrowRight size={14} strokeWidth={2} aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  )
}

function OverviewFrame({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[920px] px-6 pt-10 pb-24 sm:px-10">{children}</div>
}

/** "31h 12m left", "closes in 2d 5h", or "submissions closed": inline text. */
function TimeLeft({ deadline }: { deadline: string | null }) {
  const now = useNow(30_000)
  const at = deadline ? Date.parse(deadline) : NaN
  if (Number.isNaN(at)) return <span>no deadline set</span>
  const left = at - now
  if (left <= 0) return <span>submissions closed</span>
  return (
    <span className={cn(left < 6 * 3_600_000 && 'font-semibold text-warn')} title={`Due ${formatDeadline(at)}`}>
      {formatLeft(left)} left
    </span>
  )
}

function Welcome({ onOpen }: { onOpen: () => void }) {
  return (
    <OverviewFrame>
      <section className="card flex flex-col items-start p-8">
        <Mark size={36} />
        <h1 className="mt-5 text-xl font-bold tracking-tight">Go from hackathon rules to a finished pitch</h1>
        <p className="mt-2 max-w-[52ch] text-sm text-fg-2">
          Open the folder you are building your hackathon project in. HackMango keeps everything for it there, from the hackathon rules to the deck.
        </p>
        <button type="button" onClick={onOpen} className="btn btn-primary mt-6">
          <FolderOpen size={16} strokeWidth={2} aria-hidden /> Open a project folder
        </button>
      </section>
    </OverviewFrame>
  )
}
