import { useEffect, useState } from 'react'
import { ArrowUp, Clock, Folder, FolderSearch, Monitor } from 'lucide-react'
import { errorMessage } from '../../lib/api'
import { projectApi, type ProjectInfo } from '../../lib/finder-api'
import { cn } from '../../lib/cn'
import { Button, Input, Modal, Tabs, Truncate } from '../ui'

type Listing = Awaited<ReturnType<typeof projectApi.list>>

/**
 * Open a project folder. Three ways in: recent projects, a folder browser served by
 * the local server (inside your home folder only), or a pasted path. The OS dialog
 * is offered as a shortcut. The server validates every path.
 */
export function FolderModal({
  open,
  current,
  onClose,
  onOpen,
}: {
  open: boolean
  current: ProjectInfo | null
  onClose: () => void
  onOpen: (path: string) => Promise<void>
}) {
  const [tab, setTab] = useState('recent')
  const [recent, setRecent] = useState<{ path: string; openedAt: string }[]>([])
  const [listing, setListing] = useState<Listing | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    projectApi
      .get()
      .then((r) => {
        setRecent(r.recentProjects)
        if (!r.recentProjects.length) setTab('browse')
      })
      .catch((e) => setError(errorMessage(e)))
  }, [open])

  useEffect(() => {
    if (!open || tab !== 'browse' || listing) return
    projectApi.list(current?.path).then(setListing).catch(() => projectApi.list().then(setListing).catch((e) => setError(errorMessage(e))))
  }, [open, tab, listing, current])

  const go = async (path?: string) => {
    setError('')
    try {
      setListing(await projectApi.list(path))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const choose = async (path: string) => {
    if (!path.trim()) return
    setBusy(true)
    setError('')
    try {
      await onOpen(path.trim())
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const native = async () => {
    setError('')
    try {
      const { path } = await projectApi.pickNative()
      if (path) await choose(path)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Open project folder"
      description="HackMango keeps its state in a .hackmango folder inside it. For a folder outside your home folder, run hackmango in it."
      footer={
        <>
          <Button variant="ghost" icon={Monitor} onClick={native} className="mr-auto">
            System picker
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {tab === 'browse' && listing && (
            <Button variant="primary" loading={busy} onClick={() => choose(listing.path)}>
              Open this folder
            </Button>
          )}
        </>
      }
    >
      <div className="px-5 pt-3">
        <Tabs
          label="How to choose"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'recent', label: 'Recent', count: recent.length },
            { id: 'browse', label: 'Browse' },
            { id: 'path', label: 'Paste a path' },
          ]}
        />
      </div>

      {error && <p className="px-5 pt-3 text-xs text-err">{error}</p>}

      {tab === 'recent' && (
        <ul className="px-2 py-2" aria-label="Recent projects">
          {recent.length === 0 && <li className="px-3 py-6 text-sm text-fg-3">No recent projects yet.</li>}
          {recent.map((r) => {
            const name = r.path.split(/[\\/]/).filter(Boolean).pop() ?? r.path
            const isCurrent = r.path === current?.path
            return (
              <li key={r.path}>
                <button
                  type="button"
                  data-autofocus={isCurrent || undefined}
                  onClick={() => choose(r.path)}
                  disabled={busy}
                  className={cn(
                    'grid w-full cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-sm px-3 py-2 text-left transition-colors duration-[var(--dur-fast)]',
                    isCurrent ? 'bg-surface-3' : 'hover:bg-surface-2',
                  )}
                >
                  <Folder size={16} strokeWidth={1.75} className={isCurrent ? 'text-fg' : 'text-fg-3'} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{name}</span>
                    <span className="block text-xs text-fg-3">
                      <Truncate text={r.path} mono />
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-xs text-fg-3">
                    <Clock size={12} strokeWidth={1.75} aria-hidden />
                    {new Date(r.openedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {tab === 'browse' && (
        <div className="py-2">
          <div className="flex items-center gap-2 px-5 pb-2">
            <Button size="sm" variant="ghost" iconOnly icon={ArrowUp} aria-label="Up one folder" disabled={!listing?.parent} onClick={() => go(listing?.parent ?? undefined)} />
            <span className="min-w-0 flex-1 text-xs text-fg-2">
              <Truncate text={listing?.path ?? 'Loading…'} mono />
            </span>
          </div>
          <ul className="max-h-72 overflow-y-auto px-2" aria-label="Folders">
            {listing?.entries.length === 0 && <li className="px-3 py-4 text-sm text-fg-3">No folders here.</li>}
            {listing?.entries.map((e) => (
              <li key={e.path}>
                <button
                  type="button"
                  onClick={() => go(e.path)}
                  onDoubleClick={() => choose(e.path)}
                  className="flex w-full cursor-pointer items-center gap-3 rounded-sm px-3 py-1.5 text-left text-sm transition-colors duration-[var(--dur-fast)] hover:bg-surface-2"
                >
                  <Folder size={16} strokeWidth={1.75} className="text-fg-3" aria-hidden />
                  <span className="truncate">{e.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="px-5 pt-2 text-xs text-fg-3">Click to go into a folder, double-click to open it.</p>
        </div>
      )}

      {tab === 'path' && (
        <form
          className="flex gap-2 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault()
            void choose(typed)
          }}
        >
          <Input mono icon={FolderSearch} placeholder="C:\Users\you\projects\my-hack" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Folder path" autoFocus />
          <Button type="submit" variant="primary" loading={busy} disabled={!typed.trim()}>
            Open
          </Button>
        </form>
      )}
    </Modal>
  )
}
