import { ExternalLink, ShieldCheck, ShieldQuestion, UserRound } from 'lucide-react'
import type { EvidenceItem } from '../../../shared/finder/schemas'
import { Drawer, StatusDot } from '../../components/ui'
import { cn } from '../../lib/cn'

const SOURCE_LABEL: Record<EvidenceItem['sourceType'], string> = {
  hn: 'Hacker News',
  reddit: 'Reddit',
  github: 'GitHub',
  review: 'Review',
  forum: 'Forum',
  docs: 'Docs',
  news: 'News',
  devpost: 'Devpost',
  web: 'Web',
  user: 'Your input',
}

const sourceLabel = (e: EvidenceItem) => SOURCE_LABEL[e.sourceType]

/** verified: true = page checked; null = site blocked our check; insider items have no URL. */
export function VerifiedMark({ item, withText = false }: { item: EvidenceItem; withText?: boolean }) {
  if (!item.url)
    return (
      <span className="inline-flex items-center gap-1 text-xs text-fg-3" title="From your insider access">
        <UserRound size={12} strokeWidth={1.75} aria-hidden />
        {withText && 'from you'}
      </span>
    )
  return item.verified ? (
    <span className="inline-flex items-center gap-1 text-xs text-ok" title="Link checked: the page exists">
      <ShieldCheck size={12} strokeWidth={1.75} aria-hidden />
      {withText && 'link checked'}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs text-fg-3" title="The site blocked our check; open it to confirm">
      <ShieldQuestion size={12} strokeWidth={1.75} aria-hidden />
      {withText && 'not checked (site blocks bots)'}
    </span>
  )
}

/** One evidence line: source, title, date, workaround, verified. Opens the drawer. */
export function EvidenceRow({ item, onOpen, dense }: { item: EvidenceItem; onOpen: (e: EvidenceItem) => void; dense?: boolean }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(item)}
        className={cn(
          'grid w-full cursor-pointer grid-cols-[88px_minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-line text-left transition-colors duration-[var(--dur-fast)] hover:bg-surface-2',
          dense ? 'px-2 py-1.5' : 'px-2 py-2.5',
        )}
      >
        <span className="truncate text-xs text-fg-3">{sourceLabel(item)}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm">{item.title}</span>
          {!dense && item.quote && <span className="block truncate text-xs text-fg-3">“{item.quote}”</span>}
        </span>
        <span className="flex items-center gap-3 text-xs whitespace-nowrap text-fg-3">
          {item.workaround && (
            <span className="flex items-center gap-1.5" title={`Workaround: ${item.workaround}`}>
              <StatusDot tone="ok" /> workaround
            </span>
          )}
          {item.date && <span>{item.date.slice(0, 7)}</span>}
          <VerifiedMark item={item} />
        </span>
      </button>
    </li>
  )
}

export function EvidenceDrawer({ item, onClose }: { item: EvidenceItem | null; onClose: () => void }) {
  return (
    <Drawer
      open={!!item}
      onClose={onClose}
      title={item?.title ?? ''}
      meta={item && <span className="font-mono">{item.id}</span>}
    >
      {item && (
        <div className="flex flex-col gap-6 px-5 py-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-3">
            <span>{sourceLabel(item)}</span>
            {item.date && <span>{item.date}</span>}
            <span>{item.lens} lens</span>
            <VerifiedMark item={item} withText />
          </div>
          {item.quote && <blockquote className="border-l-2 border-line-strong pl-4 text-base text-fg">“{item.quote}”</blockquote>}
          <p className="text-sm text-fg-2">{item.summary}</p>
          {(item.who || item.situation || item.workaround || item.recurrence) && (
            <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
              {item.who && (
                <>
                  <dt className="text-fg-3">Who</dt>
                  <dd>{item.who}</dd>
                </>
              )}
              {item.situation && (
                <>
                  <dt className="text-fg-3">Situation</dt>
                  <dd>{item.situation}</dd>
                </>
              )}
              <dt className="text-fg-3">Workaround</dt>
              <dd className={item.workaround ? '' : 'text-fg-3'}>{item.workaround ?? 'None described (venting, weaker signal)'}</dd>
              {item.recurrence && (
                <>
                  <dt className="text-fg-3">Recurrence</dt>
                  <dd>{item.recurrence} of 5 across sources</dd>
                </>
              )}
            </dl>
          )}
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary self-start"
            >
              Open source <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
            </a>
          ) : (
            <p className="text-xs text-fg-3">From your insider access, so there is no link.</p>
          )}
          {item.url && <p className="font-mono text-xs break-all text-fg-3">{item.url}</p>}
        </div>
      )}
    </Drawer>
  )
}
