// The finished blueprint, drawn for people: the build plan first, then strategy and the problem.
// Each section is a full-width row: its title on the left, its content on the right.
// The same data (data model included) is saved as BLUEPRINT.md for the coding agent.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRight, ChevronRight, File, Folder, FolderOpen, RotateCcw } from 'lucide-react'
import type { BlueprintPlan, BlueprintStrategy, Milestone } from '../../../shared/blueprint/schemas'
import type { SelectedProblem } from '../../../shared/finder/schemas'
import { DetailsToggle, StatusDot, Tabs, type Tone } from '../../components/ui'
import { errorMessage } from '../../lib/api'
import { blueprintApi } from '../../lib/blueprint-api'
import { cn } from '../../lib/cn'
import { ArchitectureViewer } from './ArchitectureViewer'
import { ProblemBrief } from './ProblemBrief'

const hoursOf = (m: Milestone) => m.tasks.reduce((a, t) => a + t.hours, 0)
const fmtH = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)}h`

type TabId = 'strategy' | 'plan' | 'problem'

export function BlueprintView({
  selected,
  strategy,
  plan,
  briefPath,
  onRedraft,
}: {
  selected: SelectedProblem
  strategy: BlueprintStrategy
  plan: BlueprintPlan
  briefPath: string | null
  onRedraft: () => Promise<void>
}) {
  const [tab, setTab] = useState<TabId>('plan')
  const [redrafting, setRedrafting] = useState(false)
  const tasks = plan.milestones.flatMap((m) => m.tasks)
  const planHours = tasks.reduce((a, t) => a + t.hours, 0)

  return (
    <div>
      {/* what we are building, and the one next step */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b border-line pb-6">
        <div className="min-w-0 max-w-[64ch]">
          <p className="text-sm text-fg-3">Blueprint · {selected.hackathon.name}</p>
          <h1 className="mt-1 text-xl font-bold tracking-tight">{strategy.productName}</h1>
          <p className="mt-2 text-base text-fg-2">{strategy.pitch}</p>
          <p className="mt-3 text-sm text-fg-3">
            {plan.milestones.length} milestones · {tasks.length} tasks · {fmtH(planHours)} of work
          </p>
        </div>
        <StartBuilding hasBrief={!!briefPath} />
      </header>

      <Tabs
        className="mt-6"
        label="Blueprint sections"
        value={tab}
        onChange={(id) => setTab(id as TabId)}
        tabs={[
          { id: 'plan', label: 'Build plan' },
          { id: 'strategy', label: 'Strategy' },
          { id: 'problem', label: 'Problem' },
        ]}
      />

      <div className="mt-2">
        {tab === 'strategy' && <StrategyTab strategy={strategy} />}
        {tab === 'plan' && <PlanTab plan={plan} />}
        {tab === 'problem' && (
          <div className="pt-8">
            <ProblemBrief selected={selected} />
          </div>
        )}
      </div>

      <div className="mt-12 border-t border-line pt-6">
        <button
          type="button"
          disabled={redrafting}
          onClick={async () => {
            setRedrafting(true)
            try {
              await onRedraft()
            } finally {
              setRedrafting(false)
            }
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-fg-3 transition-colors duration-[var(--dur-fast)] hover:text-fg disabled:cursor-progress"
        >
          <RotateCcw size={14} strokeWidth={2} aria-hidden /> Redraft from scratch
        </button>
      </div>
    </div>
  )
}

const FILE_MANAGER = /Win/i.test(navigator.userAgent) ? 'Explorer' : /Mac/i.test(navigator.userAgent) ? 'Finder' : 'file manager'

/** The hand-off: one clear next step, and a quiet way to see the brief file. */
function StartBuilding({ hasBrief }: { hasBrief: boolean }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const show = async () => {
    setBusy(true)
    setNote(null)
    try {
      await blueprintApi.reveal()
      setNote(`Opened in ${FILE_MANAGER}`)
    } catch (e) {
      setNote(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-2 lg:items-end">
      <Link to="/build" className="btn btn-primary">
        Start building <ArrowRight size={16} strokeWidth={2} aria-hidden />
      </Link>
      {hasBrief && (
        <button
          type="button"
          onClick={show}
          disabled={busy}
          className="flex cursor-pointer items-center gap-1.5 text-xs text-fg-3 transition-colors duration-[var(--dur-fast)] hover:text-fg disabled:cursor-progress"
        >
          <FolderOpen size={12} strokeWidth={2} aria-hidden />
          Show <span className="font-mono">BLUEPRINT.md</span> in {FILE_MANAGER}
        </button>
      )}
      {note && (
        <p className="text-xs text-fg-3" role="status">
          {note}
        </p>
      )}
    </div>
  )
}

/* ================================================================ layout */

/** One full-width section: title (and a short note) on the left, content on the right. */
function Row({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-1 gap-x-10 gap-y-3 border-b border-line py-8 last:border-b-0 md:grid-cols-[200px_minmax(0,1fr)]" aria-label={title}>
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <p className="mt-1 text-sm text-fg-3">{note}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** Plain label/value lines inside a row. */
function Lines({ items }: { items: { label: ReactNode; value: ReactNode; meta?: ReactNode; muted?: boolean }[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((x, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 py-3 first:pt-0 last:pb-0">
          <span className="min-w-0">
            <span className={cn('block text-sm font-medium', x.muted && 'text-fg-3 line-through decoration-fg-3/60')}>{x.label}</span>
            {x.value && <span className="mt-0.5 block text-sm text-fg-2">{x.value}</span>}
          </span>
          {x.meta && <span className="text-sm text-fg-3 tabular-nums">{x.meta}</span>}
        </li>
      ))}
    </ul>
  )
}

/* ================================================================ build plan */

const LAYER_LABEL: Record<BlueprintPlan['stack'][number]['layer'], string> = {
  frontend: 'Interface',
  backend: 'Server',
  data: 'Data',
  ai: 'AI',
  infra: 'Hosting',
  other: 'Tooling',
}

/** A short purpose line: the plan's own `purpose`, or the first clause of `why` for older plans. */
const purposeOf = (x: BlueprintPlan['stack'][number]) => x.purpose ?? x.why.split(/[.;:,–—(]/)[0].trim()

function PlanTab({ plan }: { plan: BlueprintPlan }) {
  return (
    <div>
      <Row title="Architecture" note="How the parts connect.">
        <ArchitectureViewer spec={plan.architecture} bare />
      </Row>

      <Row title="Stack" note={`${plan.stack.length} parts`}>
        <ul className="divide-y divide-line">
          {plan.stack.map((x) => (
            <li key={x.layer + x.choice} className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-4 py-3 first:pt-0 last:pb-0" title={x.why}>
              <span className="text-sm text-fg-3">{LAYER_LABEL[x.layer]}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{x.choice}</span>
                <span className="mt-0.5 block text-sm text-fg-2">
                  {purposeOf(x)}
                  {x.sponsor && <span className="text-fg-3"> · sponsor {x.sponsor}</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Row>

      <Row title="Milestones" note="Each ends with something you can demo.">
        <ol className="divide-y divide-line">
          {plan.milestones.map((m, i) => (
            <MilestoneRow key={m.id} m={m} n={i + 1} />
          ))}
        </ol>
      </Row>

      <DetailsToggle storageKey="hackmango.blueprint.plan.details" label="Details for the coding agent" hideLabel="Hide details" className="mt-6">
        <div>
          <Row title="Setup" note={`${plan.setup.length} steps`}>
            <ol className="flex flex-col gap-2">
              {plan.setup.map((x, i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-3">
                  <span className="pt-1.5 text-xs text-fg-3 tabular-nums">{i + 1}</span>
                  <code className="block rounded-md border border-line bg-surface-1 px-3 py-1.5 font-mono text-xs leading-5 break-words text-fg-2">{x}</code>
                </li>
              ))}
            </ol>
          </Row>
          <Row title="Rules for the agent" note={`${plan.agentRules.length} rules`}>
            <ol className="flex flex-col gap-2">
              {plan.agentRules.map((x, i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-3 text-sm text-fg-2">
                  <span className="text-xs leading-5 text-fg-3 tabular-nums">{i + 1}</span>
                  {x}
                </li>
              ))}
            </ol>
          </Row>
          <Row title="Files" note={`${plan.fileTree.length} paths`}>
            <FileTree paths={plan.fileTree} />
          </Row>
          {plan.openQuestions.length > 0 && (
            <Row title="Open questions" note="Decide before or during the build.">
              <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-fg-2">
                {plan.openQuestions.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </Row>
          )}
        </div>
      </DetailsToggle>
    </div>
  )
}

/** One milestone: name, goal and effort; its tasks open on click. */
function MilestoneRow({ m, n }: { m: Milestone; n: number }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="group grid w-full cursor-pointer grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-x-3 text-left">
        <span className="pt-0.5 text-sm text-fg-3 tabular-nums">{n}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {m.name}
            <ChevronRight size={14} strokeWidth={2} className={cn('text-fg-3 transition-transform duration-[var(--dur-fast)]', open && 'rotate-90')} aria-hidden />
          </span>
          <span className="mt-0.5 block text-sm text-fg-2">{m.goal}</span>
        </span>
        <span className="text-sm text-fg-3 tabular-nums">
          {m.tasks.length} tasks · {fmtH(hoursOf(m))}
        </span>
      </button>
      {open && (
        <ul className="mt-2 ml-9 flex flex-col gap-1">
          {m.tasks.map((t) => (
            <li key={t.id} className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-fg-2">{t.title}</span>
              <span className="shrink-0 text-fg-3 tabular-nums">{fmtH(t.hours)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/* ================================================================ strategy */

const SEVERITY_TONE: Record<'low' | 'medium' | 'high', Tone> = { low: 'neutral', medium: 'warn', high: 'err' }

type Feature = BlueprintStrategy['features'][number]

function StrategyTab({ strategy: s }: { strategy: BlueprintStrategy }) {
  const pick = (k: Feature['priority']) => s.features.filter((f) => f.priority === k)
  const scope = (items: Feature[], muted = false) => items.map((f) => ({ label: f.name, value: f.why, meta: fmtH(f.hours), muted }))
  const must = pick('must')
  const should = pick('should')
  const cut = pick('cut')
  const total = s.judgingPlan.reduce((a, j) => a + (j.weight ?? 0), 0)

  return (
    <div>
      <Row title="The idea">
        <dl className="grid grid-cols-[120px_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
          <dt className="text-fg-3">Core insight</dt>
          <dd>{s.coreInsight}</dd>
          <dt className="text-fg-3">Winning angle</dt>
          <dd>{s.winningAngle}</dd>
          <dt className="text-fg-3">Built for</dt>
          <dd>{s.targetUser.who}</dd>
          <dt className="text-fg-3">The moment</dt>
          <dd>{s.targetUser.moment}</dd>
        </dl>
      </Row>

      <Row title="Must have" note="The demo fails without these.">
        <Lines items={scope(must)} />
      </Row>
      {should.length > 0 && (
        <Row title="If time allows" note="Once the must-haves work.">
          <Lines items={scope(should)} />
        </Row>
      )}
      {cut.length > 0 && (
        <Row title="Not building" note="Left out on purpose.">
          <Lines items={scope(cut, true)} />
        </Row>
      )}

      <DetailsToggle storageKey="hackmango.blueprint.strategy.details" className="mt-6">
        <div>
          <Row title="Judging plan" note={total ? 'Share of the score, and how the demo earns it.' : 'No weights published.'}>
            <Lines
              items={[...s.judgingPlan]
                .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))
                .map((j) => ({ label: j.criterion, value: j.howWeScore, meta: total && j.weight !== null ? `${Math.round((j.weight / total) * 100)}%` : '–' }))}
            />
          </Row>
          <Row title="Risks" note={`${s.risks.length}`}>
            <ul className="divide-y divide-line">
              {s.risks.map((r) => (
                <li key={r.risk} className="grid grid-cols-[16px_minmax(0,1fr)] gap-x-3 py-3 first:pt-0 last:pb-0">
                  <StatusDot tone={SEVERITY_TONE[r.severity]} className="mt-1.5" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {r.risk}
                      <span className="ml-2 text-xs font-normal text-fg-3">{r.severity}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-fg-2">{r.mitigation}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Row>
          {s.sponsorUse.length > 0 && (
            <Row title="Sponsor tech">
              <Lines items={s.sponsorUse.map((x) => ({ label: x.sponsor, value: x.how }))} />
            </Row>
          )}
        </div>
      </DetailsToggle>
    </div>
  )
}

/* ================================================================ file tree */

type TreeNode = { name: string; path: string; dir: boolean; children: TreeNode[] }

/** Paths -> a tree, adding the folders a path implies (data/options.csv -> data/), folders first. */
function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', dir: true, children: [] }
  for (const raw of paths) {
    const p = raw.replace(/\\/g, '/').replace(/^\.\//, '')
    const parts = p.replace(/\/$/, '').split('/').filter(Boolean)
    let at = root
    parts.forEach((name, i) => {
      const dir = i < parts.length - 1 || p.endsWith('/')
      let next = at.children.find((c) => c.name === name)
      if (!next) {
        next = { name, path: parts.slice(0, i + 1).join('/'), dir, children: [] }
        at.children.push(next)
      }
      next.dir ||= dir
      at = next
    })
  }
  const sort = (n: TreeNode) => {
    n.children.sort((x, y) => Number(y.dir) - Number(x.dir) || x.name.localeCompare(y.name))
    n.children.forEach(sort)
  }
  sort(root)
  return root.children
}

/** The planned files as a quiet tree: loose root files first, then each top-level
 *  folder in its own column. Folders open and close; guide lines show depth. */
function FileTree({ paths }: { paths: string[] }) {
  const top = buildTree(paths)
  const rootFiles = top.filter((n) => !n.dir)
  const folders = top.filter((n) => n.dir)
  return (
    <div>
      <div className="columns-1 gap-8 sm:columns-2 xl:columns-3">
        {rootFiles.length > 0 && (
          <ul className="mb-4 break-inside-avoid">
            {rootFiles.map((n) => (
              <TreeRow key={n.path} node={n} />
            ))}
          </ul>
        )}
        {folders.map((n) => (
          <ul key={n.path} className="mb-4 break-inside-avoid">
            <TreeRow node={n} />
          </ul>
        ))}
      </div>
    </div>
  )
}

function TreeRow({ node }: { node: TreeNode }) {
  const [open, setOpen] = useState(true)
  if (!node.dir)
    return (
      <li className="flex h-6 items-center gap-2 text-fg-3">
        <File size={13} strokeWidth={1.75} className="shrink-0 opacity-70" aria-hidden />
        <span className="truncate font-mono text-xs" title={node.path}>
          {node.name}
        </span>
      </li>
    )
  const Icon = open ? FolderOpen : Folder
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex h-6 w-full cursor-pointer items-center gap-2 rounded-sm text-left text-fg-2 hover:text-fg"
      >
        <Icon size={13} strokeWidth={1.75} className="shrink-0" aria-hidden />
        <span className="truncate font-mono text-xs font-medium">{node.name}</span>
        {!open && node.children.length > 0 && <span className="text-xs text-fg-3">{node.children.length}</span>}
      </button>
      {open && node.children.length > 0 && (
        <ul className="ml-[6px] border-l border-line pl-3">
          {node.children.map((c) => (
            <TreeRow key={c.path} node={c} />
          ))}
        </ul>
      )}
    </li>
  )
}
