// The bar above the slide: insert text, pictures and shapes; undo and redo; and quick
// formatting for whatever is selected (the full set is in the panel on the right).

import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Circle, Heading1, Heading2, ImagePlus, Italic, Link2, List, Minus, Redo2, Shapes, Square, SquareDashed, Trash2, Type, Underline, Undo2, Upload, RectangleHorizontal } from 'lucide-react'
import type { DeckTheme, SlideElement, TextElement } from '../../../shared/deck/schemas'
import { FONTS } from '../../../shared/deck/themes'
import { Button, Input } from '../../components/ui'
import { cn } from '../../lib/cn'
import { ColorPicker, IconToggle, Menu, MenuItem, Stepper } from './controls'

export type Insert =
  | { kind: 'heading' | 'subheading' | 'body' | 'list' }
  | { kind: 'rect' | 'rounded' | 'circle' | 'line' }
  | { kind: 'upload' | 'placeholder' }
  | { kind: 'url'; url: string }

function MenuButton({ icon: Icon, label, toggle, open }: { icon: typeof Type; label: string; toggle: () => void; open: boolean }) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      className={cn('flex h-7 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-xs font-medium text-fg-2 hover:bg-surface-3 hover:text-fg', open && 'bg-surface-3 text-fg')}
    >
      <Icon size={14} strokeWidth={1.75} aria-hidden /> {label}
    </button>
  )
}

function UrlForm({ onAdd }: { onAdd: (url: string) => void }) {
  const [url, setUrl] = useState('')
  const ok = /^https?:\/\//i.test(url.trim())
  return (
    <form
      className="flex gap-1.5 px-1.5 pt-1.5 pb-1"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onAdd(url.trim())
      }}
    >
      <Input inputSize="sm" placeholder="https://… image link" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Image link" />
      <Button size="sm" type="submit" disabled={!ok}>
        Add
      </Button>
    </form>
  )
}

export function Toolbar({
  theme,
  element,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onInsert,
  onPatch,
  onDelete,
  onReplaceImage,
}: {
  theme: DeckTheme
  element: SlideElement | null
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onInsert: (i: Insert) => void
  onPatch: (p: Partial<SlideElement>) => void
  onDelete: () => void
  onReplaceImage: () => void
}) {
  const t = element?.type === 'text' ? element : null
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1 rounded-md border border-line bg-surface-1 px-1.5 py-1 shadow-hi" role="toolbar" aria-label="Slide tools">
      <Menu trigger={(toggle, open) => <MenuButton icon={Type} label="Text" toggle={toggle} open={open} />}>
        {(close) => (
          <>
            <MenuItem icon={Heading1} label="Heading" onClick={() => (onInsert({ kind: 'heading' }), close())} />
            <MenuItem icon={Heading2} label="Subheading" onClick={() => (onInsert({ kind: 'subheading' }), close())} />
            <MenuItem icon={Type} label="Body text" onClick={() => (onInsert({ kind: 'body' }), close())} />
            <MenuItem icon={List} label="Bulleted list" onClick={() => (onInsert({ kind: 'list' }), close())} />
          </>
        )}
      </Menu>
      <Menu trigger={(toggle, open) => <MenuButton icon={ImagePlus} label="Picture" toggle={toggle} open={open} />}>
        {(close) => (
          <>
            <MenuItem icon={Upload} label="Upload from computer" hint="or drop / paste" onClick={() => (onInsert({ kind: 'upload' }), close())} />
            <MenuItem icon={SquareDashed} label="Empty picture frame" onClick={() => (onInsert({ kind: 'placeholder' }), close())} />
            <p className="flex items-center gap-1.5 px-2.5 pt-2 text-xs text-fg-3">
              <Link2 size={12} aria-hidden /> from a link
            </p>
            <UrlForm onAdd={(url) => (onInsert({ kind: 'url', url }), close())} />
          </>
        )}
      </Menu>
      <Menu trigger={(toggle, open) => <MenuButton icon={Shapes} label="Shape" toggle={toggle} open={open} />}>
        {(close) => (
          <>
            <MenuItem icon={Square} label="Square" onClick={() => (onInsert({ kind: 'rect' }), close())} />
            <MenuItem icon={RectangleHorizontal} label="Rounded box" onClick={() => (onInsert({ kind: 'rounded' }), close())} />
            <MenuItem icon={Circle} label="Circle" onClick={() => (onInsert({ kind: 'circle' }), close())} />
            <MenuItem icon={Minus} label="Line" onClick={() => (onInsert({ kind: 'line' }), close())} />
          </>
        )}
      </Menu>

      <span className="mx-1 h-5 w-px bg-line" />
      <IconToggle icon={Undo2} label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo} />
      <IconToggle icon={Redo2} label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={onRedo} />

      {element && <span className="mx-1 h-5 w-px bg-line" />}
      {t && (
        <>
          <select
            aria-label="Font"
            value={t.font}
            onChange={(e) => onPatch({ font: e.target.value as TextElement['font'] })}
            className="h-7 w-36 cursor-pointer rounded-sm border border-line bg-surface-2 px-1.5 text-xs text-fg-2 outline-none"
          >
            <option value="heading">Heading · {theme.headingFont}</option>
            <option value="body">Body · {theme.bodyFont}</option>
            {FONTS.map((f) => (
              <option key={f.family} value={f.family}>
                {f.family}
              </option>
            ))}
          </select>
          <Stepper label="font size" value={t.size} min={0.4} max={40} step={0.2} onChange={(size) => onPatch({ size })} />
          <IconToggle icon={Bold} label="Bold" active={t.weight >= 700} onClick={() => onPatch({ weight: t.weight >= 700 ? 400 : 700 })} />
          <IconToggle icon={Italic} label="Italic" active={t.italic} onClick={() => onPatch({ italic: !t.italic })} />
          <IconToggle icon={Underline} label="Underline" active={t.underline} onClick={() => onPatch({ underline: !t.underline })} />
          <IconToggle
            icon={t.align === 'center' ? AlignCenter : t.align === 'right' ? AlignRight : AlignLeft}
            label="Alignment"
            onClick={() => onPatch({ align: t.align === 'left' ? 'center' : t.align === 'center' ? 'right' : 'left' })}
          />
          <ColorPicker compact label="Text colour" value={t.color} theme={theme} onChange={(color) => onPatch({ color })} />
        </>
      )}
      {element?.type === 'shape' && <ColorPicker compact label="Fill" value={element.fill} theme={theme} allowTransparent onChange={(fill) => onPatch({ fill })} />}
      {element?.type === 'image' && (
        <Button size="sm" variant="ghost" icon={Upload} onClick={onReplaceImage}>
          {element.src ? 'Replace' : 'Upload'}
        </Button>
      )}
      {element && <IconToggle icon={Trash2} label="Delete (Del)" onClick={onDelete} />}
    </div>
  )
}
