// The editor's right panel: the selected element's properties, the slide's background,
// and the deck's theme (presets, palette, fonts).

import { useState } from 'react'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  ChevronDown,
  ChevronUp,
  Copy,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  Trash2,
  Underline,
  Upload,
  CaseUpper,
} from 'lucide-react'
import type { Color, Deck, DeckSlide, DeckTheme, ImageElement, ShapeElement, SlideElement, TextElement } from '../../../shared/deck/schemas'
import { COLOR_TOKEN_LABEL, COLOR_TOKENS, FONTS, THEMES, fontCss, type FontFamily } from '../../../shared/deck/themes'
import { Button, Checkbox, Input, Select } from '../../components/ui'
import { Segmented } from '../../components/ui/Segmented'
import { cn } from '../../lib/cn'
import { ColorPicker, IconToggle, Stepper } from './controls'

export type Arrange = 'front' | 'forward' | 'backward' | 'back'

const FONT_OPTIONS = (theme: DeckTheme) => [
  { value: 'heading', label: `Theme heading · ${theme.headingFont}` },
  { value: 'body', label: `Theme body · ${theme.bodyFont}` },
  ...FONTS.map((f) => ({ value: f.family, label: f.family })),
]

const WEIGHTS = [
  { value: '300', label: 'Light' },
  { value: '400', label: 'Regular' },
  { value: '500', label: 'Medium' },
  { value: '600', label: 'Semibold' },
  { value: '700', label: 'Bold' },
  { value: '800', label: 'Extra bold' },
  { value: '900', label: 'Black' },
]

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0 text-xs text-fg-3">{label}</span>
      <div className="flex min-w-0 items-center justify-end gap-1">{children}</div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <p className="text-xs font-medium text-fg-2">{title}</p>
      {children}
    </section>
  )
}

/* ------------------------------------------------------------------ element */

export function TextFormat({ e, theme, onPatch }: { e: TextElement; theme: DeckTheme; onPatch: (p: Partial<TextElement>) => void }) {
  return (
    <>
      <Select selectSize="sm" aria-label="Font" value={e.font} onChange={(ev) => onPatch({ font: ev.target.value as TextElement['font'] })} options={FONT_OPTIONS(theme)} />
      <Row label="Size">
        <Stepper label="font size" value={e.size} min={0.4} max={40} step={0.2} onChange={(size) => onPatch({ size })} />
      </Row>
      <Row label="Weight">
        <Select selectSize="sm" aria-label="Weight" value={String(e.weight)} onChange={(ev) => onPatch({ weight: Number(ev.target.value) })} options={WEIGHTS} />
      </Row>
      <div className="flex flex-wrap items-center gap-0.5">
        <IconToggle icon={Bold} label="Bold" active={e.weight >= 700} onClick={() => onPatch({ weight: e.weight >= 700 ? 400 : 700 })} />
        <IconToggle icon={Italic} label="Italic" active={e.italic} onClick={() => onPatch({ italic: !e.italic })} />
        <IconToggle icon={Underline} label="Underline" active={e.underline} onClick={() => onPatch({ underline: !e.underline })} />
        <IconToggle icon={CaseUpper} label="Capitals" active={e.uppercase} onClick={() => onPatch({ uppercase: !e.uppercase })} />
        <span className="mx-1 h-4 w-px bg-line" />
        <IconToggle icon={AlignLeft} label="Align left" active={e.align === 'left'} onClick={() => onPatch({ align: 'left' })} />
        <IconToggle icon={AlignCenter} label="Centre" active={e.align === 'center'} onClick={() => onPatch({ align: 'center' })} />
        <IconToggle icon={AlignRight} label="Align right" active={e.align === 'right'} onClick={() => onPatch({ align: 'right' })} />
      </div>
      <div className="flex flex-wrap items-center gap-0.5">
        <IconToggle icon={Pilcrow} label="Plain text" active={e.list === 'none'} onClick={() => onPatch({ list: 'none' })} />
        <IconToggle icon={List} label="Bullets (one per line)" active={e.list === 'bullet'} onClick={() => onPatch({ list: 'bullet' })} />
        <IconToggle icon={ListOrdered} label="Numbered (one per line)" active={e.list === 'number'} onClick={() => onPatch({ list: 'number' })} />
        <span className="mx-1 h-4 w-px bg-line" />
        <IconToggle icon={AlignVerticalJustifyStart} label="Top" active={e.valign === 'top'} onClick={() => onPatch({ valign: 'top' })} />
        <IconToggle icon={AlignVerticalJustifyCenter} label="Middle" active={e.valign === 'middle'} onClick={() => onPatch({ valign: 'middle' })} />
        <IconToggle icon={AlignVerticalJustifyEnd} label="Bottom" active={e.valign === 'bottom'} onClick={() => onPatch({ valign: 'bottom' })} />
      </div>
      <Row label="Colour">
        <div className="w-36">
          <ColorPicker label="Text colour" value={e.color} theme={theme} onChange={(color) => onPatch({ color })} />
        </div>
      </Row>
      <Row label="Highlight">
        <div className="w-36">
          <ColorPicker label="Highlight" value={e.background} theme={theme} allowTransparent onChange={(background) => onPatch({ background })} />
        </div>
      </Row>
      <Row label="Line height">
        <Stepper label="line height" value={e.lineHeight} min={0.7} max={3} step={0.05} onChange={(lineHeight) => onPatch({ lineHeight })} />
      </Row>
      <Row label="Letter spacing">
        <Stepper label="letter spacing" value={e.letterSpacing} min={-0.2} max={1} step={0.01} onChange={(letterSpacing) => onPatch({ letterSpacing })} />
      </Row>
    </>
  )
}

function ImageFormat({ e, onPatch, onUpload }: { e: ImageElement; onPatch: (p: Partial<ImageElement>) => void; onUpload: () => void }) {
  const [url, setUrl] = useState('')
  return (
    <>
      <Button size="sm" icon={Upload} onClick={onUpload}>
        {e.src ? 'Replace picture' : 'Upload a picture'}
      </Button>
      <form
        className="flex gap-1.5"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (/^https?:\/\//i.test(url.trim())) {
            onPatch({ src: url.trim() })
            setUrl('')
          }
        }}
      >
        <Input inputSize="sm" placeholder="or paste an image link" value={url} onChange={(ev) => setUrl(ev.target.value)} aria-label="Image link" />
        <Button size="sm" type="submit" disabled={!/^https?:\/\//i.test(url.trim())}>
          Use
        </Button>
      </form>
      <Row label="Fit">
        <Segmented
          label="Fit"
          value={e.fit}
          onChange={(fit) => onPatch({ fit })}
          options={[
            { value: 'cover', label: 'Fill' },
            { value: 'contain', label: 'Fit' },
          ]}
        />
      </Row>
      <Row label="Corners">
        <Stepper label="corner radius" value={e.radius} min={0} max={50} step={0.5} onChange={(radius) => onPatch({ radius })} />
      </Row>
      <Input inputSize="sm" placeholder="Describe the picture" value={e.alt} onChange={(ev) => onPatch({ alt: ev.target.value })} aria-label="Picture description" />
      {e.src && (
        <Button size="sm" variant="ghost" onClick={() => onPatch({ src: '' })}>
          Remove picture (keep the frame)
        </Button>
      )}
    </>
  )
}

function ShapeFormat({ e, theme, onPatch }: { e: ShapeElement; theme: DeckTheme; onPatch: (p: Partial<ShapeElement>) => void }) {
  return (
    <>
      <Segmented
        label="Shape"
        value={e.shape}
        onChange={(shape) => onPatch({ shape })}
        options={[
          { value: 'rect', label: 'Box' },
          { value: 'ellipse', label: 'Circle' },
          { value: 'line', label: 'Line' },
        ]}
      />
      <Row label="Fill">
        <div className="w-36">
          <ColorPicker label="Fill" value={e.fill} theme={theme} allowTransparent onChange={(fill) => onPatch({ fill })} />
        </div>
      </Row>
      <Row label="Outline">
        <div className="w-36">
          <ColorPicker label="Outline" value={e.stroke} theme={theme} allowTransparent onChange={(stroke) => onPatch({ stroke, strokeWidth: e.strokeWidth || 0.2 })} />
        </div>
      </Row>
      <Row label="Outline width">
        <Stepper label="outline width" value={e.strokeWidth} min={0} max={10} step={0.1} onChange={(strokeWidth) => onPatch({ strokeWidth })} />
      </Row>
      {e.shape === 'rect' && (
        <Row label="Corners">
          <Stepper label="corner radius" value={e.radius} min={0} max={50} step={0.5} onChange={(radius) => onPatch({ radius })} />
        </Row>
      )}
    </>
  )
}

function ElementPanel({
  e,
  theme,
  onPatch,
  onArrange,
  onDuplicate,
  onDelete,
  onUpload,
}: {
  e: SlideElement
  theme: DeckTheme
  onPatch: (p: Partial<SlideElement>) => void
  onArrange: (a: Arrange) => void
  onDuplicate: () => void
  onDelete: () => void
  onUpload: () => void
}) {
  return (
    <div className="flex flex-col gap-4">
      <Section title={e.type === 'text' ? 'Text' : e.type === 'image' ? 'Picture' : 'Shape'}>
        {e.type === 'text' && <TextFormat e={e} theme={theme} onPatch={onPatch} />}
        {e.type === 'image' && <ImageFormat e={e} onPatch={onPatch} onUpload={onUpload} />}
        {e.type === 'shape' && <ShapeFormat e={e} theme={theme} onPatch={onPatch} />}
      </Section>
      <Section title="Position">
        <div className="grid grid-cols-2 gap-2">
          {(['x', 'y', 'w', 'h'] as const).map((k) => (
            <label key={k} className="flex items-center gap-1.5 text-xs text-fg-3">
              <span className="w-3 uppercase">{k}</span>
              <Stepper label={{ x: 'left', y: 'top', w: 'width', h: 'height' }[k]} value={e[k]} min={k === 'w' || k === 'h' ? 0.5 : -100} max={200} step={0.5} onChange={(v) => onPatch({ [k]: v })} />
            </label>
          ))}
        </div>
        <Row label="Opacity">
          <input type="range" min={0} max={1} step={0.05} value={e.opacity} onChange={(ev) => onPatch({ opacity: Number(ev.target.value) })} className="w-32 accent-[rgb(232_141_204)]" aria-label="Opacity" />
        </Row>
        <div className="flex flex-wrap items-center gap-0.5">
          <IconToggle icon={ArrowUpToLine} label="Bring to front" onClick={() => onArrange('front')} />
          <IconToggle icon={ChevronUp} label="Bring forward ( ] )" onClick={() => onArrange('forward')} />
          <IconToggle icon={ChevronDown} label="Send backward ( [ )" onClick={() => onArrange('backward')} />
          <IconToggle icon={ArrowDownToLine} label="Send to back" onClick={() => onArrange('back')} />
          <span className="mx-1 h-4 w-px bg-line" />
          <IconToggle icon={Copy} label="Duplicate (Ctrl+D)" onClick={onDuplicate} />
          <IconToggle icon={Trash2} label="Delete (Del)" onClick={onDelete} />
        </div>
      </Section>
    </div>
  )
}

/* ------------------------------------------------------------------ slide */

function SlidePanel({ slide, theme, onPatch, onAllBackgrounds }: { slide: DeckSlide; theme: DeckTheme; onPatch: (p: Partial<DeckSlide>) => void; onAllBackgrounds: (c: Color | null) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Section title="Background">
        <ColorPicker label="Slide background" value={slide.background ?? 'bg'} theme={theme} onChange={(c) => onPatch({ background: c === 'bg' ? null : c })} />
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => onAllBackgrounds(slide.background)}>
            Use on every slide
          </Button>
          {slide.background && (
            <Button size="sm" variant="ghost" onClick={() => onPatch({ background: null })}>
              Theme background
            </Button>
          )}
        </div>
      </Section>
      <Section title="Tips">
        <ul className="flex flex-col gap-1.5 text-xs text-fg-3">
          <li>Double-click text to type. Drag to move; drag a corner to resize.</li>
          <li>Drop or paste a picture onto the slide, or double-click a picture frame.</li>
          <li>Hold Alt while dragging to stop snapping, Shift to keep proportions.</li>
          <li>Ctrl+Z undo · Ctrl+D duplicate · arrows nudge · [ ] layer order.</li>
        </ul>
      </Section>
    </div>
  )
}

/* ------------------------------------------------------------------ theme */

function ThemePanel({ theme, onTheme, onPreset }: { theme: DeckTheme; onTheme: (t: DeckTheme) => void; onPreset: (id: string) => void }) {
  const font = (k: 'headingFont' | 'bodyFont') => (
    <Select selectSize="sm" aria-label={k === 'headingFont' ? 'Heading font' : 'Body font'} value={theme[k]} onChange={(ev) => onTheme({ ...theme, [k]: ev.target.value as FontFamily })} options={FONTS.map((f) => ({ value: f.family, label: f.family }))} />
  )
  return (
    <div className="flex flex-col gap-4">
      <Section title="Themes">
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onPreset(t.id)}
              aria-pressed={theme.preset === t.id}
              className={cn('cursor-pointer overflow-hidden rounded-sm border text-left transition-colors duration-[var(--dur-fast)]', theme.preset === t.id ? 'border-[rgb(232_141_204)]' : 'border-line hover:border-line-strong')}
            >
              <span className="flex aspect-video flex-col justify-center gap-1 px-2.5" style={{ background: t.colors.bg, color: t.colors.text }}>
                <span className="text-[15px] leading-none font-bold" style={{ fontFamily: fontCss(t.headingFont) }}>
                  Aa
                </span>
                <span className="flex gap-1">
                  {(['accent', 'surface', 'muted'] as const).map((k) => (
                    <span key={k} className="size-2.5 rounded-full" style={{ background: t.colors[k] }} />
                  ))}
                </span>
              </span>
              <span className="block px-2 py-1 text-xs text-fg-2">{t.name}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Colours">
        {COLOR_TOKENS.map((k) => (
          <label key={k} className="flex items-center justify-between gap-3 text-xs text-fg-3">
            {COLOR_TOKEN_LABEL[k]}
            <span className="flex items-center gap-2">
              <span className="font-mono">{theme.colors[k]}</span>
              <input type="color" value={theme.colors[k]} onChange={(ev) => onTheme({ ...theme, colors: { ...theme.colors, [k]: ev.target.value } })} className="h-7 w-10 cursor-pointer rounded-sm border border-line bg-transparent" aria-label={COLOR_TOKEN_LABEL[k]} />
            </span>
          </label>
        ))}
      </Section>
      <Section title="Fonts">
        <span className="text-xs text-fg-3">Headings</span>
        {font('headingFont')}
        <p className="truncate text-lg leading-tight font-bold" style={{ fontFamily: fontCss(theme.headingFont) }}>
          Pitch it in three minutes
        </p>
        <span className="text-xs text-fg-3">Body</span>
        {font('bodyFont')}
        <p className="text-sm text-fg-2" style={{ fontFamily: fontCss(theme.bodyFont) }}>
          The quick brown fox jumps over the lazy dog.
        </p>
      </Section>
      <Section title="Footer">
        <Checkbox checked={theme.footer} onChange={(footer) => onTheme({ ...theme, footer })}>
          <span className="text-sm">Deck title and slide number</span>
        </Checkbox>
      </Section>
    </div>
  )
}

/* ------------------------------------------------------------------ panel */

export type InspectorTab = 'element' | 'slide' | 'theme'

export function Inspector({
  tab,
  setTab,
  deck,
  slide,
  element,
  onPatchElement,
  onArrange,
  onDuplicate,
  onDelete,
  onUpload,
  onPatchSlide,
  onAllBackgrounds,
  onTheme,
  onPreset,
}: {
  tab: InspectorTab
  setTab: (t: InspectorTab) => void
  deck: Deck
  slide: DeckSlide
  element: SlideElement | null
  onPatchElement: (p: Partial<SlideElement>) => void
  onArrange: (a: Arrange) => void
  onDuplicate: () => void
  onDelete: () => void
  onUpload: () => void
  onPatchSlide: (p: Partial<DeckSlide>) => void
  onAllBackgrounds: (c: Color | null) => void
  onTheme: (t: DeckTheme) => void
  onPreset: (id: string) => void
}) {
  const shown = tab === 'element' && !element ? 'slide' : tab
  return (
    <aside className="flex min-h-0 w-72 shrink-0 flex-col border-l border-line" aria-label="Design">
      <div className="shrink-0 border-b border-line px-3 py-2">
        <Segmented
          label="Panel"
          value={shown}
          onChange={setTab}
          options={[
            ...(element ? [{ value: 'element' as const, label: element.type === 'text' ? 'Text' : element.type === 'image' ? 'Picture' : 'Shape' }] : []),
            { value: 'slide' as const, label: 'Slide' },
            { value: 'theme' as const, label: 'Theme' },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-24">
        {shown === 'element' && element && (
          <ElementPanel e={element} theme={deck.theme} onPatch={onPatchElement} onArrange={onArrange} onDuplicate={onDuplicate} onDelete={onDelete} onUpload={onUpload} />
        )}
        {shown === 'slide' && <SlidePanel slide={slide} theme={deck.theme} onPatch={onPatchSlide} onAllBackgrounds={onAllBackgrounds} />}
        {shown === 'theme' && <ThemePanel theme={deck.theme} onTheme={onTheme} onPreset={onPreset} />}
      </div>
    </aside>
  )
}
