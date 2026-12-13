// One slide, drawn at any size. Positions are in % of the slide and sizes in cqw (1% of
// its width), so the same markup is the filmstrip thumbnail, the editor stage, the
// presentation and the PDF page. The theme arrives as CSS variables on the frame.

import type { ReactNode } from 'react'
import { ImagePlus } from 'lucide-react'
import type { Deck, DeckSlide, SlideElement, TextElement } from '../../../shared/deck/schemas'
import { cn } from '../../lib/cn'
import { boxStyle, cssColor, textStyle, themeVars } from './slide-style'

const VALIGN = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const

function TextBody({ e, placeholder }: { e: TextElement; placeholder?: boolean }) {
  const lines = e.text.split('\n')
  const empty = !e.text.trim()
  return (
    <div
      className="flex h-full flex-col"
      style={{ ...textStyle(e), justifyContent: VALIGN[e.valign], background: cssColor(e.background), padding: e.background === 'transparent' ? 0 : '0.6em 0.8em', borderRadius: '0.3em' }}
    >
      {empty ? (
        placeholder ? <span style={{ opacity: 0.35 }}>Type something</span> : null
      ) : e.list === 'none' ? (
        <span className="break-words whitespace-pre-wrap">{e.text}</span>
      ) : (
        <ul className="flex flex-col" style={{ gap: '0.35em' }}>
          {lines.map((l, i) =>
            l.trim() ? (
              <li key={i} className="grid items-baseline" style={{ gridTemplateColumns: e.list === 'number' ? '1.7em minmax(0,1fr)' : '1.2em minmax(0,1fr)' }}>
                <span style={{ color: 'var(--d-accent)', fontWeight: 700 }} aria-hidden>
                  {e.list === 'number' ? `${lines.slice(0, i + 1).filter((x) => x.trim()).length}.` : '•'}
                </span>
                <span className="break-words">{l}</span>
              </li>
            ) : null,
          )}
        </ul>
      )}
    </div>
  )
}

/** One element's visual. `editor` shows placeholders that the presentation and PDF leave out. */
export function ElementView({ e, editor, children }: { e: SlideElement; editor?: boolean; children?: ReactNode }) {
  if (e.type === 'text') return <div style={boxStyle(e)}>{children ?? <TextBody e={e} placeholder={editor} />}</div>
  if (e.type === 'image')
    return (
      <div style={{ ...boxStyle(e), borderRadius: `${e.radius}cqw` }} className="overflow-hidden">
        {e.src ? (
          <img src={e.src} alt={e.alt} draggable={false} className="block size-full select-none" style={{ objectFit: e.fit }} />
        ) : editor ? (
          <div
            className="flex size-full flex-col items-center justify-center gap-[0.6cqw] text-[1.2cqw]"
            style={{ border: '0.15cqw dashed var(--d-muted)', borderRadius: 'inherit', color: 'var(--d-muted)', background: 'color-mix(in srgb, var(--d-surface) 60%, transparent)' }}
          >
            <ImagePlus style={{ width: '3cqw', height: '3cqw' }} strokeWidth={1.5} aria-hidden />
            <span>{e.alt || 'Picture'}: drop one here or double-click</span>
          </div>
        ) : null}
      </div>
    )
  return (
    <div
      style={{
        ...boxStyle(e),
        background: cssColor(e.fill),
        border: e.strokeWidth > 0 ? `${e.strokeWidth}cqw solid ${cssColor(e.stroke)}` : undefined,
        borderRadius: e.shape === 'ellipse' ? '50%' : e.shape === 'line' ? '999px' : `${e.radius}cqw`,
      }}
    />
  )
}

/** The slide's frame: background, theme variables and footer. The elements go inside. */
export function SlideFrame({
  deck,
  slide,
  index,
  total,
  className,
  children,
  frameRef,
  ...rest
}: {
  deck: Pick<Deck, 'title' | 'theme'>
  slide: DeckSlide
  index: number
  total: number
  className?: string
  children: ReactNode
  frameRef?: React.Ref<HTMLDivElement>
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'children'>) {
  return (
    <div
      ref={frameRef}
      className={cn('relative aspect-video w-full overflow-hidden [container-type:inline-size]', className)}
      style={{ ...themeVars(deck.theme), background: cssColor(slide.background ?? 'bg'), color: 'var(--d-text)', fontFamily: 'var(--d-body)' }}
      {...rest}
    >
      {children}
      {deck.theme.footer && (
        <p className="pointer-events-none absolute inset-x-[6.5cqw] bottom-[2.6cqw] flex justify-between text-[1.1cqw] leading-none" style={{ color: 'var(--d-muted)' }}>
          <span>{deck.title}</span>
          <span className="tabular-nums">
            {index + 1} / {total}
          </span>
        </p>
      )}
    </div>
  )
}

export function SlideView({ deck, slide, index, total, className }: { deck: Pick<Deck, 'title' | 'theme'>; slide: DeckSlide; index: number; total: number; className?: string }) {
  return (
    <SlideFrame deck={deck} slide={slide} index={index} total={total} className={className}>
      {slide.elements.map((e) => (
        <ElementView key={e.id} e={e} />
      ))}
    </SlideFrame>
  )
}

