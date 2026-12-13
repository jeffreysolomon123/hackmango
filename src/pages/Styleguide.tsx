import { useState, type ReactNode } from 'react'
import { ArrowRight, Check, FolderOpen, Link2, Pickaxe, RotateCcw, Search } from 'lucide-react'
import { HoursRuler } from '../components/shell/HoursRuler'
import { Mark, Wordmark } from '../components/shell/Logo'
import { useShell } from '../components/shell/shell-context'
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Kbd,
  Modal,
  Numeral,
  PageHeader,
  RailNode,
  ScoreBar,
  Select,
  Skeleton,
  StatusDot,
  StatusPill,
  Stepper,
  Tabs,
  Tooltip,
  Truncate,
  type ButtonVariant,
} from '../components/ui'
import { cn } from '../lib/cn'
import { formatRemaining, useNow } from '../lib/hooks'
import { hackathon } from '../mock/hackathon'
import { pipeline } from '../mock/pipeline'
import { models, rubric, weightedScore } from '../mock/workspace'
import { AccentLab } from './AccentLab'

/* ------------------------------------------------------------------ layout helpers */

const SECTIONS = [
  { id: 'signature', label: 'Signature elements' },
  { id: 'colour', label: 'Colour' },
  { id: 'type', label: 'Type' },
  { id: 'space', label: 'Space, radii, borders' },
  { id: 'motion', label: 'Motion' },
  { id: 'components', label: 'Components' },
  { id: 'shell', label: 'Shell' },
]

/** A timing-sheet row: number + title on the left, content on the right. */
function Section({ index, title, note, children }: { index: number; title: string; note: string; children: ReactNode }) {
  const id = SECTIONS[index].id
  return (
    <section id={id} className="grid scroll-mt-6 grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 border-t border-line py-10 lg:grid-cols-[200px_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-6 lg:self-start">
        <p className="text-xs text-fg-3">{String(index + 1).padStart(2, '0')}</p>
        <h2 className="mt-1 text-lg font-bold tracking-tight">{title}</h2>
        <p className="mt-2 text-sm text-fg-2">{note}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

/** Component row inside a section: name on the left, specimen on the right. */
function Row({ name, rule, children }: { name: string; rule?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-3 border-b border-line py-6 first:pt-0 last:border-b-0 min-[1440px]:grid-cols-[160px_minmax(0,1fr)]">
      <div>
        <p className="text-sm font-medium">{name}</p>
        {rule && <p className="mt-1 text-xs text-fg-3">{rule}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

const Sub = ({ children }: { children: ReactNode }) => <h3 className="text-sm font-medium">{children}</h3>

/* ------------------------------------------------------------------ data for specimens */

const COLOURS: { group: string; items: { token: string; value: string; use: string; contrast?: string }[] }[] = [
  {
    group: 'Canvas and surfaces',
    items: [
      { token: 'bg', value: '#0c0c0a', use: 'App canvas, top bar.' },
      { token: 'surface-1', value: '#121210', use: 'Sidebar, cards, dialogs.' },
      { token: 'surface-2', value: '#191916', use: 'Inputs, row hover.' },
      { token: 'surface-3', value: '#21211d', use: 'Selected row, tooltip.' },
    ],
  },
  {
    group: 'Lines',
    items: [
      { token: 'line', value: 'rgb(236 236 220 / .08)', use: 'Default hairline between regions.' },
      { token: 'line-strong', value: 'rgb(236 236 220 / .14)', use: 'Control borders, dividers that must be seen.' },
    ],
  },
  {
    group: 'Text',
    items: [
      { token: 'fg', value: '#f4efe4', use: 'Headings, values, primary text.', contrast: '17.1' },
      { token: 'fg-2', value: '#a39b8a', use: 'Body copy, secondary labels.', contrast: '7.1' },
      { token: 'fg-3', value: '#958d7c', use: 'Metadata, axis labels, hints.', contrast: '5.9' },
    ],
  },
  {
    group: 'Accent (one)',
    items: [
      {
        token: 'accent',
        value: '#ffb020',
        use: 'Mango. Primary action (text in on-mango #1f1500), active nav (mango-soft fill), filled rubric bars, the one key figure per page.',
        contrast: '10.7',
      },
    ],
  },
  {
    group: 'Status (muted)',
    items: [
      { token: 'ok', value: '#7bc96f', use: 'Leaf. Completed ticks, connected dot; dot or text only.', contrast: '9.7' },
      { token: 'warn', value: '#d0a65e', use: 'Dot or text only. At risk, over budget.', contrast: '8.7' },
      { token: 'err', value: '#d97c6a', use: 'Dot or text only. Failed, missing.', contrast: '6.6' },
    ],
  },
]

const TYPE = [
  { cls: 'text-display font-black tracking-tight', spec: '56 / 56 · 900 · −0.02em', use: 'The one key figure on a page', sample: '31h 12m' },
  { cls: 'text-xl font-bold tracking-tight', spec: '28 / 32 · 700 · −0.02em', use: 'Page title', sample: 'Pick the problem worth 48 hours' },
  { cls: 'text-lg font-bold tracking-tight', spec: '18 / 24 · 700 · −0.02em', use: 'Section and dialog titles', sample: 'Rubric coverage' },
  { cls: 'text-base text-fg-2', spec: '14 / 22 · 400', use: 'Body copy', sample: 'Flood alerts reach residents 40 minutes late.' },
  { cls: 'text-sm font-medium', spec: '13 / 20 · 500', use: 'Nav, buttons, table cells', sample: 'Lock in strategy' },
  { cls: 'text-xs text-fg-3', spec: '12 / 16 · 500', use: 'Metadata, hints, axis labels', sample: 'updated 4m ago · 3 sources' },
]

const SPACING = [1, 2, 3, 4, 6, 8, 10, 12, 16]

const BUTTON_ROWS: { variant: ButtonVariant; label: string }[] = [
  { variant: 'primary', label: 'Lock in' },
  { variant: 'secondary', label: 'Parse' },
  { variant: 'ghost', label: 'Skip' },
  { variant: 'danger', label: 'Discard' },
]
const STATES = ['default', 'hover', 'focus', 'active', 'disabled', 'loading'] as const

/* ------------------------------------------------------------------ page */

export default function Styleguide() {
  const now = useNow()
  const { collapsed, setCollapsed, openFolderModal } = useShell()
  const [replay, setReplay] = useState(0)
  const [tab, setTab] = useState('ranked')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [url, setUrl] = useState('')
  const remaining = hackathon.endsAt - now
  const remH = Math.floor(remaining / 3_600_000)
  const remM = Math.floor((remaining % 3_600_000) / 60_000)

  return (
    <div className="mx-auto flex max-w-[1280px] gap-12 px-8 pt-8 pb-24">
      <div className="min-w-0 flex-1">
        <PageHeader
          eyebrow="design system · v0.1"
          title="Styleguide"
          description="Tokens, components and the three signature elements. Nothing else gets built until this page is approved."
          meta={
            <>
              <span>Satoshi · 6 sizes</span>
              <span>1 accent</span>
              <span>4px grid</span>
              <span>dark only</span>
            </>
          }
          actions={<StatusPill tone="warn">awaiting review</StatusPill>}
        />

        {/* 01 ---------------------------------------------------------- signature */}
        <Section
          index={0}
          title="Signature elements"
          note="Three elements that make hackmate recognisable. Each one carries live information; none is decoration."
        >
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <Sub>A · Hours ruler</Sub>
              <span className="text-xs text-fg-3">top bar, every page</span>
            </div>
            <p className="max-w-[64ch] text-sm text-fg-2">
              One tick per hour of the event. Solid ticks have passed, faint ones remain. Milestones sit on the axis and
              a single accent line marks now.
            </p>
            <div className="mt-2 border-y border-line py-5">
              <HoursRuler
                startsAt={hackathon.startsAt}
                endsAt={hackathon.endsAt}
                now={now}
                milestones={hackathon.milestones}
                size="large"
              />
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-fg-3">
              <li className="flex items-center gap-2">
                <span className="h-3 w-px bg-fg-3" /> elapsed hour
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-px bg-line-strong" /> remaining hour
              </li>
              <li className="flex items-center gap-2">
                <span className="size-[7px] rotate-45 border border-fg-2" /> milestone
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-px bg-accent" /> now
              </li>
            </ul>
          </div>

          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] border-t border-line lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* B: rail */}
            <div className="flex flex-col gap-3 pt-6 lg:border-r lg:border-line lg:pr-8">
              <div className="flex items-baseline justify-between gap-4">
                <Sub>B · Pipeline status icons</Sub>
                <span className="text-xs text-fg-3">sidebar</span>
              </div>
              <p className="text-sm text-fg-2">
                Each module's icon is its status, so the sidebar reads as a progress list without extra chrome. Icons
                keep their position when the sidebar collapses.
              </p>
              <div className="mt-2 flex gap-8">
                <ul className="w-52">
                  {pipeline.map((s) => (
                    <li
                      key={s.id}
                      className={cn(
                        'flex h-8 items-center gap-2 rounded-md pl-2 text-base font-medium',
                        s.status === 'current' && 'bg-surface-3',
                      )}
                    >
                      <span className="grid w-6 place-items-center">
                        <RailNode status={s.status} />
                      </span>
                      <span
                        className={cn(
                          'flex-1 truncate',
                          s.status === 'current' ? 'text-fg' : s.status === 'locked' ? 'text-fg-3' : 'text-fg-2',
                        )}
                      >
                        {s.label}
                      </span>
                    </li>
                  ))}
                </ul>
                <ul className="flex flex-col gap-2 pt-1 text-xs whitespace-nowrap text-fg-3">
                  <li className="flex items-center gap-2">
                    <RailNode status="done" /> done
                  </li>
                  <li className="flex items-center gap-2">
                    <RailNode status="current" /> in progress
                  </li>
                  <li className="flex items-center gap-2">
                    <RailNode status="locked" /> locked
                  </li>
                </ul>
              </div>
            </div>

            {/* C: numerals + sectors */}
            <div className="flex min-w-0 flex-col gap-3 pt-6 lg:pl-8">
              <div className="flex items-baseline justify-between gap-4">
                <Sub>C · Race numerals and sector bars</Sub>
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setReplay((r) => r + 1)}>
                  Replay
                </Button>
              </div>
              <p className="text-sm text-fg-2">
                The key figure is set huge and eases in. Scores are split into ten sectors. Only the page's most
                important score gets the accent.
              </p>
              <div className="mt-2 flex flex-wrap items-end gap-x-10 gap-y-4">
                <div>
                  <p className="text-xs text-fg-3">time left</p>
                  <p className="mt-1 flex items-baseline">
                    <Numeral value={remH} replay={replay} />
                    <span className="mr-3 text-xl font-bold text-fg-3">h</span>
                    <Numeral value={remM} replay={replay} />
                    <span className="text-xl font-bold text-fg-3">m</span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-fg-3">projected score</p>
                  <p className="mt-1">
                    <Numeral value={weightedScore} decimals={1} accent replay={replay} />
                    <span className="text-lg font-bold text-fg-3"> /10</span>
                  </p>
                </div>
              </div>
              <div key={replay} className="mt-4 flex flex-col gap-3">
                {rubric.map((r) => (
                  <ScoreBar key={r.criterion} label={r.criterion} hint={`${r.weight}%`} value={r.score} />
                ))}
              </div>
            </div>
          </div>
        </Section>

        {/* 02 ---------------------------------------------------------- colour */}
        <Section
          index={1}
          title="Colour"
          note="About 90% of every screen is neutral. The silver accent is a signal, not a theme."
        >
          <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line text-xs text-fg-3">
                <th className="w-12 pb-2 font-medium" />
                <th className="pb-2 font-medium">token</th>
                <th className="hidden pb-2 font-medium xl:table-cell">value</th>
                <th className="pb-2 font-medium">use</th>
                <th className="pb-2 text-right font-medium">on bg</th>
              </tr>
            </thead>
            {COLOURS.map((g) => (
              <tbody key={g.group}>
                <tr>
                  <td colSpan={5} className="pt-5 pb-2 text-xs font-medium text-fg-2">
                    {g.group}
                  </td>
                </tr>
                {g.items.map((c) => (
                  <tr key={c.token} className="border-t border-line">
                    <td className="py-2.5">
                      <span
                        className="block size-7 rounded-sm border border-line-strong"
                        style={{ background: `var(--color-${c.token})` }}
                      />
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-xs whitespace-nowrap">{c.token}</td>
                    <td className="hidden py-2.5 pr-4 font-mono text-xs whitespace-nowrap text-fg-3 xl:table-cell">{c.value}</td>
                    <td className="py-2.5 pr-4 text-sm text-fg-2">{c.use}</td>
                    <td className="py-2.5 text-right text-xs text-fg-3">{c.contrast ? `${c.contrast}:1` : ''}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          </div>
          <p className="mt-6 max-w-[64ch] text-xs text-fg-3">
            Contrast is measured against the canvas. Every text token passes WCAG AA (4.5:1) on all four surfaces;
            fg-3 bottoms out at 4.6:1 on surface-3.
          </p>
          <AccentLab />
        </Section>

        {/* 03 ---------------------------------------------------------- type */}
        <Section
          index={2}
          title="Type"
          note="Satoshi only. Six sizes, never more than three in one region. Big and heavy against small and quiet."
        >
          <div className="flex flex-col">
            {TYPE.map((t) => (
              <div
                key={t.spec}
                className="grid grid-cols-[minmax(0,1fr)] items-baseline gap-x-8 gap-y-1 border-b border-line py-4 first:pt-0 xl:grid-cols-[minmax(0,1fr)_220px]"
              >
                <p className={cn('min-w-0 truncate', t.cls)}>{t.sample}</p>
                <div className="text-xs">
                  <p className="font-mono text-fg-2">{t.spec}</p>
                  <p className="text-fg-3">{t.use}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-3">
            <div>
              <p className="label">pipeline</p>
              <p className="mt-2 text-xs text-fg-3">
                The one uppercase label style, 12px with wide tracking. Used only for group labels and page eyebrows.
              </p>
            </div>
            <div>
              <p className="text-xs text-fg-3">tabular figures, everywhere</p>
              <div className="mt-2 inline-flex flex-col items-end text-lg font-bold">
                <span>11:11</span>
                <span>08:47</span>
                <span>10.0</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-fg-3">mono: paths, code, metadata only</p>
              <p className="mt-2 font-mono text-xs break-all text-fg-2">C:\dev\hackathons\floodline</p>
              <p className="font-mono text-xs text-fg-2">npm run dev</p>
            </div>
          </div>
        </Section>

        {/* 04 ---------------------------------------------------------- space */}
        <Section
          index={3}
          title="Space, radii, borders"
          note="Everything sits on a 4px grid. Tight inside a group, generous between groups."
        >
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <Sub>Spacing</Sub>
              <ul className="mt-4 flex flex-col gap-2">
                {SPACING.map((s) => (
                  <li key={s} className="grid grid-cols-[48px_48px_minmax(0,1fr)] items-center text-xs">
                    <span className="font-mono text-fg-2">{s}</span>
                    <span className="text-fg-3">{s * 4}px</span>
                    <span className="h-2 bg-fg-3/40" style={{ width: s * 4 }} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-8">
              <div>
                <Sub>Radii</Sub>
                <div className="mt-4 flex gap-6">
                  {[
                    ['sm', '4px', 'controls, chips'],
                    ['md', '8px', 'cards, panels'],
                    ['lg', '12px', 'dialogs only'],
                  ].map(([k, v, use]) => (
                    <div key={k} className="flex flex-col gap-2">
                      <span
                        className="block size-14 border border-line-strong bg-surface-2"
                        style={{ borderRadius: `var(--radius-${k})` }}
                      />
                      <span className="font-mono text-xs text-fg-2">
                        {k} · {v}
                      </span>
                      <span className="text-xs text-fg-3">{use}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <Sub>Borders and elevation</Sub>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-md border border-line p-3">
                    <p className="font-mono text-fg-2">line</p>
                    <p className="text-fg-3">default hairline</p>
                  </div>
                  <div className="rounded-md border border-line-strong p-3">
                    <p className="font-mono text-fg-2">line-strong</p>
                    <p className="text-fg-3">controls</p>
                  </div>
                  <div className="card p-3">
                    <p className="font-mono text-fg-2">shadow-hi</p>
                    <p className="text-fg-3">1px top highlight</p>
                  </div>
                  <div className="rounded-md border border-line-strong bg-surface-3 p-3 shadow-pop">
                    <p className="font-mono text-fg-2">shadow-pop</p>
                    <p className="text-fg-3">floating layers only</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Section>

        {/* 05 ---------------------------------------------------------- motion */}
        <Section
          index={4}
          title="Motion"
          note="Short, ease-out, never looping. Turned off for anyone who prefers reduced motion."
        >
          <table className="w-full border-collapse text-left text-sm">
            <tbody>
              {[
                ['dur-fast', '160ms', 'Hover and focus colour changes.'],
                ['dur-base', '200ms', 'Sidebar collapse, dialog open.'],
                ['dur-slow', '240ms', 'Page reveal (40ms stagger), numerals easing in.'],
                ['ease-out', 'cubic-bezier(.2, .8, .2, 1)', 'Everything. No bounce, no spring.'],
              ].map(([t, v, u]) => (
                <tr key={t} className="border-b border-line last:border-b-0">
                  <td className="w-32 py-3 font-mono text-xs">{t}</td>
                  <td className="w-56 py-3 font-mono text-xs text-fg-3">{v}</td>
                  <td className="py-3 text-fg-2">{u}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs text-fg-3">
            One exception to "never looping": the spinner inside a busy button, and only while real work runs.
          </p>
        </Section>

        {/* 06 ---------------------------------------------------------- components */}
        <Section
          index={5}
          title="Components"
          note="Every state shown. Hover, focus and active are forced here so you can see them without interacting."
        >
          <Row name="Button" rule="One primary per view. Fill changes on hover; nothing moves.">
            <div className="overflow-x-auto">
              <table className="border-collapse text-left">
                <thead>
                  <tr className="text-xs text-fg-3">
                    <th className="pr-4 pb-3 font-medium" />
                    {STATES.map((s) => (
                      <th key={s} className="pr-4 pb-3 font-medium">
                        {s}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {BUTTON_ROWS.map((b) => (
                    <tr key={b.variant}>
                      <td className="py-1.5 pr-4 font-mono text-xs text-fg-3">{b.variant}</td>
                      {STATES.map((s) => (
                        <td key={s} className="py-1.5 pr-4">
                          <Button
                            variant={b.variant}
                            force={s === 'hover' || s === 'focus' || s === 'active' ? s : undefined}
                            disabled={s === 'disabled'}
                            loading={s === 'loading'}
                            tabIndex={-1}
                          >
                            {b.label}
                          </Button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button variant="primary" iconRight={ArrowRight}>
                Continue to build plan
              </Button>
              <Button icon={Pickaxe} kbd="Ctrl R">
                Run miner
              </Button>
              <Button size="sm" icon={Link2}>
                Copy link
              </Button>
              <Tooltip content="Search">
                <Button variant="ghost" iconOnly icon={Search} aria-label="Search" />
              </Tooltip>
              <Button variant="ghost" size="sm" iconOnly icon={RotateCcw} aria-label="Retry" />
            </div>
          </Row>

          <Row name="Input" rule="Lighter than the canvas, hairline border. Accent border on focus.">
            <div className="grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2">
              <Field label="Hackathon URL" hint="We read the rules, prizes and judging criteria from this page.">
                {(id) => (
                  <Input
                    id={id}
                    icon={Link2}
                    placeholder="https://example-hackathon.dev/rules"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Hover (forced)">{(id) => <Input id={id} force="hover" defaultValue="Example Hackathon 2026" />}</Field>
              <Field label="Focus (forced)">{(id) => <Input id={id} force="focus" defaultValue="48" />}</Field>
              <Field label="Repository" error="Not a public GitHub URL.">
                {(id) => <Input id={id} invalid mono defaultValue="git@internal:floodwatch.git" />}
              </Field>
              <Field label="Hours available" hint="Locked after Strategist.">
                {(id) => <Input id={id} disabled defaultValue="31" />}
              </Field>
              <Field label="Small">{(id) => <Input id={id} inputSize="sm" placeholder="Filter problems" icon={Search} />}</Field>
            </div>
          </Row>

          <Row name="Select" rule="Native select, styled. Keyboard and screen readers work for free.">
            <div className="flex flex-wrap items-end gap-4">
              <Field label="Default model">
                {(id) => (
                  <Select id={id} className="w-48" options={models.map((m) => ({ value: m.id, label: m.label }))} />
                )}
              </Field>
              <Select
                selectSize="sm"
                aria-label="Sort"
                className="w-40"
                options={[
                  { value: 'fit', label: 'Sort: rubric fit' },
                  { value: 'feas', label: 'Sort: feasibility' },
                ]}
              />
              <Select aria-label="Disabled" disabled className="w-40" options={[{ value: 'x', label: 'Disabled' }]} />
            </div>
          </Row>

          <Row name="Tabs" rule="Underline tabs. Arrow keys move between them.">
            <Tabs
              label="Problems"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'ranked', label: 'Ranked', count: 6 },
                { id: 'shortlist', label: 'Shortlist', count: 2 },
                { id: 'discarded', label: 'Discarded', count: 3 },
              ]}
            />
          </Row>

          <Row name="Status" rule="A dot or coloured text. The chip is for row-level status only, never for decoration.">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap gap-2">
                <StatusPill tone="ok">links tested</StatusPill>
                <StatusPill tone="warn">video 3:12 of 3:00</StatusPill>
                <StatusPill tone="err">repo url missing</StatusPill>
                <StatusPill>draft</StatusPill>
                <StatusPill tone="accent">in progress</StatusPill>
              </div>
              <div className="flex flex-wrap gap-6 text-sm text-fg-2">
                <span className="flex items-center gap-2">
                  <StatusDot tone="ok" /> 4 of 6 checks pass
                </span>
                <span className="flex items-center gap-2">
                  <StatusDot tone="warn" /> scope over by 3h
                </span>
                <span className="text-err">2 required fields empty</span>
              </div>
            </div>
          </Row>

          <Row name="ScoreBar" rule="Ten sectors and a tabular value. Neutral unless it is the page's key score.">
            <div className="grid grid-cols-1 gap-x-10 gap-y-4 md:grid-cols-2">
              <div className="flex flex-col gap-3">
                <ScoreBar label="Rubric fit" value={8.4} />
                <ScoreBar label="Sponsor fit" value={6.0} />
                <ScoreBar label="Feasibility in 31h" value={7.2} />
              </div>
              <ScoreBar label="Overall" hint="key score" value={7.6} size="lg" emphasis />
            </div>
          </Row>

          <Row name="Stepper" rule="The same nodes as the pipeline rail, laid out in a line.">
            <div className="overflow-x-auto pb-1">
              <Stepper
                steps={[
                  { label: 'Paste URL', status: 'done' },
                  { label: 'Review details', status: 'done' },
                  { label: 'Confirm hours', status: 'current' },
                  { label: 'Start miner', status: 'locked' },
                ]}
              />
            </div>
          </Row>

          <Row name="Tooltip and truncation" rule="300ms delay. Truncated text shows its full value on hover.">
            <div className="flex flex-wrap items-center gap-6">
              <Tooltip content="Opens the folder picker">
                <Button size="sm">Hover me</Button>
              </Tooltip>
              <div className="w-64 text-xs text-fg-2">
                <Truncate mono text="C:\Users\dev\Documents\projects\volunteer-tools\pantry-sync\src\server" />
              </div>
            </div>
          </Row>

          <Row name="Kbd" rule="Shown next to the action it triggers, never in a list of its own.">
            <div className="flex flex-wrap items-center gap-6 text-sm text-fg-2">
              <span className="flex items-center gap-2">
                Open folder <Kbd>Ctrl</Kbd>
                <Kbd>O</Kbd>
              </span>
              <span className="flex items-center gap-2">
                Collapse sidebar <Kbd>[</Kbd>
              </span>
              <span className="flex items-center gap-2">
                Send <Kbd>Enter</Kbd>
              </span>
              <span className="flex items-center gap-2">
                Close <Kbd>Esc</Kbd>
              </span>
            </div>
          </Row>

          <Row name="Card" rule="Only for a self-contained object: a problem, a slide, a dialog. Regions use hairlines instead.">
            <Card
              className="max-w-[560px]"
              title={
                <span className="flex items-center gap-2">
                  <span className="text-fg-3">#1</span> Flood alerts arrive after the water does
                </span>
              }
              actions={<span className="text-xs text-fg-3">4 sources</span>}
            >
              <p className="text-sm text-fg-2">
                County gauges update hourly; residents in low-lying streets get SMS alerts 40 minutes after levels cross
                the threshold.
              </p>
              <div className="mt-4 grid grid-cols-3 gap-4">
                <ScoreBar label="Rubric" value={8.4} />
                <ScoreBar label="Sponsor" value={6.0} />
                <ScoreBar label="Feasible" value={7.2} />
              </div>
            </Card>
          </Row>

          <Row name="EmptyState" rule="Left-aligned. Says what is missing and the one thing to do next.">
            <EmptyState
              icon={Pickaxe}
              title="No problems mined yet"
              description="Run the miner on the intake brief. It reads the rules page and sponsor docs, then ranks problems by rubric fit."
              action={
                <>
                  <Button variant="primary" size="sm">
                    Run miner
                  </Button>
                  <Button variant="ghost" size="sm">
                    Add one by hand
                  </Button>
                </>
              }
            />
          </Row>

          <Row name="Skeleton" rule="Static blocks shaped like the real layout. No shimmer.">
            <ul className="flex flex-col">
              {[0, 1, 2].map((i) => (
                <li key={i} className="grid grid-cols-[24px_minmax(0,1fr)_160px] items-center gap-4 border-b border-line py-3 last:border-b-0">
                  <Skeleton className="h-3 w-5" />
                  <span className="flex flex-col gap-2">
                    <Skeleton className={cn('h-3', i === 1 ? 'w-2/5' : 'w-1/2')} />
                    <Skeleton className={cn('h-3', i === 2 ? 'w-3/5' : 'w-4/5')} />
                  </span>
                  <Skeleton className="h-1.5 w-full" />
                </li>
              ))}
            </ul>
          </Row>

          <Row name="Modal" rule="Native dialog: focus trap, Esc, inert background. One primary action in the footer.">
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setConfirmOpen(true)}>Open confirm dialog</Button>
              <Button icon={FolderOpen} onClick={openFolderModal} kbd="Ctrl O">
                Open folder picker
              </Button>
            </div>
            <Modal
              open={confirmOpen}
              onClose={() => setConfirmOpen(false)}
              title="Lock in strategy?"
              description="Build Plan unlocks and the cut list becomes binding. You can unlock it again, but the plan resets."
              footer={
                <>
                  <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
                    Keep editing
                  </Button>
                  <Button variant="primary" icon={Check} onClick={() => setConfirmOpen(false)}>
                    Lock in
                  </Button>
                </>
              }
            >
              <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-y-2 px-5 py-4 text-sm">
                <dt className="text-fg-3">Angle</dt>
                <dd>Street-level flood alerts from crowd-reported gauges</dd>
                <dt className="text-fg-3">Sponsor targets</dt>
                <dd>Mapping API, SMS gateway</dd>
                <dt className="text-fg-3">Cut</dt>
                <dd>Admin dashboard, multi-language</dd>
              </dl>
            </Modal>
          </Row>

          <Row name="PageHeader" rule="Eyebrow, title, one sentence, optional meta and actions. See the top of this page.">
            <p className="text-sm text-fg-2">The title is the only 28px text on a page; the key figure is the only 56px.</p>
          </Row>
        </Section>

        {/* 07 ---------------------------------------------------------- shell */}
        <Section index={6} title="Shell" note="The sidebar and top bar around this page are the live components.">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2">
            <div className="flex flex-col gap-3">
              <Sub>Sidebar</Sub>
              <div className="flex items-center gap-2.5">
                <Mark size={36} />
                <Wordmark />
              </div>
              <ul className="flex flex-col gap-1.5 text-sm text-fg-2">
                <li>Mark and wordmark: two corner brackets around a solid accent square, a target in the viewfinder.</li>
                <li>Two groups, workspace and pipeline. Settings and agent status sit at the bottom.</li>
                <li>Active item: surface-3 fill. Workspace items also tint their icon with the accent.</li>
                <li>Collapses to 56px. Icons and rail nodes keep their x-position.</li>
              </ul>
              <div className="mt-2 flex items-center gap-3">
                <Button size="sm" onClick={() => setCollapsed(!collapsed)} kbd="[">
                  {collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <Sub>Top bar</Sub>
              <ul className="flex flex-col gap-1.5 text-sm text-fg-2">
                <li>Project folder: name and mono path, full path in a tooltip.</li>
                <li>Open folder opens the picker: recent projects, a folder browser, or a pasted path.</li>
                <li>Model selector: Sonnet, Opus, Haiku, Codex (placeholders).</li>
                <li>
                  Countdown: <span className="font-bold text-fg">{formatRemaining(remaining)}</span> left, refreshed
                  every 15s. The hours ruler sits directly below.
                </li>
              </ul>
            </div>
          </div>
        </Section>
      </div>

      {/* on-this-page index */}
      <nav className="sticky top-8 hidden w-40 shrink-0 self-start min-[1440px]:block" aria-label="On this page">
        <p className="text-xs text-fg-3">on this page</p>
        <ol className="mt-3 flex flex-col gap-2 border-l border-line">
          {SECTIONS.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="-ml-px flex gap-2 border-l border-transparent pl-3 text-xs text-fg-2 transition-colors duration-[var(--dur-fast)] hover:border-fg-3 hover:text-fg"
              >
                <span className="text-fg-3">{String(i + 1).padStart(2, '0')}</span>
                {s.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  )
}
