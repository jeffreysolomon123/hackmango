// "~1.2M tokens": the projected token use of an action, shown next to every
// button that runs an agent. Hover for the breakdown and where the numbers come from.

import { AGENT_LABEL, formatTokens, type CallCount, type CallKind } from '../../../shared/tokens'
import { cn } from '../../lib/cn'
import { useProjection } from '../../lib/tokens'
import { Tooltip } from './Tooltip'

const KIND_LABEL: Record<CallKind, string> = {
  context: 'Read hackathon page',
  searchspace: 'Search space',
  lens: 'Evidence lens',
  generate: 'Generator',
  dedupe: 'Dedupe',
  novelty: 'Novelty check',
  judge: 'Tournament judge',
  finalize: 'Finalize',
  chat: 'Chat reply',
  blueprint: 'Blueprint step',
  deck: 'Deck draft',
  build: 'Build task',
}

export function TokenEstimate({
  calls,
  label = 'tokens',
  suffix,
  className,
}: {
  calls: CallCount[]
  /** Word after the number ("tokens", "tokens per message"). */
  label?: string
  /** Extra text after the label, e.g. " left". */
  suffix?: string
  className?: string
}) {
  const p = useProjection(calls)
  if (!p.calls) return null
  const basis =
    p.measured >= 0.999
      ? `From the average of your past ${AGENT_LABEL[p.agent]} calls.`
      : p.measured > 0
        ? `${Math.round(p.measured * 100)}% from your past ${AGENT_LABEL[p.agent]} calls, the rest from baseline guesses.`
        : `Baseline guesses for ${AGENT_LABEL[p.agent]}; they adjust to your own calls after a few runs.`
  return (
    <Tooltip
      content={
        <span className="block max-w-[34ch] text-left">
          <span className="block font-medium">
            ~{formatTokens(p.tokens)} tokens · {p.calls} agent call{p.calls === 1 ? '' : 's'}
          </span>
          {p.rows.length > 1 &&
            p.rows.map((r) => (
              <span key={r.kind} className="mt-0.5 flex justify-between gap-4 text-fg-2">
                <span>
                  {KIND_LABEL[r.kind]} ×{r.count}
                </span>
                <span className="font-mono">{formatTokens(r.tokens)}</span>
              </span>
            ))}
          <span className="mt-1 block text-fg-3">{basis}</span>
          {p.mock && <span className="mt-1 block text-fg-3">Mock agent is on: these calls use no tokens.</span>}
        </span>
      }
    >
      <span tabIndex={0} className={cn('rounded-sm text-xs whitespace-nowrap text-fg-3 tabular-nums', className)}>
        ~{formatTokens(p.tokens)} {label}
        {suffix}
      </span>
    </Tooltip>
  )
}
