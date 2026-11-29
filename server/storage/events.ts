// Append-only event log per run (events.jsonl). Line number = event index, so the
// UI can reconnect and replay from any line (spec §3, §7).

import { EventEmitter } from 'node:events'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { FinderEvent, type FinderEventInput } from '../../shared/finder/schemas.ts'

export type LoggedEvent = { line: number; event: FinderEvent }

/** In-process fan-out of new events to live SSE subscribers. */
const bus = new EventEmitter()
bus.setMaxListeners(0)

export async function readEvents(file: string, from = 0): Promise<LoggedEvent[]> {
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw e
  }
  const lines = raw.split('\n')
  if (lines.at(-1) === '') lines.pop()
  const out: LoggedEvent[] = []
  for (let i = Math.max(0, from); i < lines.length; i++) {
    try {
      out.push({ line: i, event: FinderEvent.parse(JSON.parse(lines[i])) })
    } catch {
      // A torn last line from a crash: skip it rather than break replay.
    }
  }
  return out
}

/**
 * One writer per run. Appends are queued so line numbers stay in order even
 * when several stages log at once.
 */
export class EventLog {
  private queue: Promise<unknown> = Promise.resolve()
  private count = -1
  readonly runId: string
  readonly file: string

  private constructor(runId: string, file: string) {
    this.runId = runId
    this.file = file
  }

  private static open_ = new Map<string, Promise<EventLog>>()

  /** Returns the single writer for this file, creating it once (so line numbers can't collide). */
  static open(runId: string, file: string): Promise<EventLog> {
    let p = EventLog.open_.get(file)
    if (!p) {
      p = EventLog.create(runId, file)
      EventLog.open_.set(file, p)
      p.catch(() => EventLog.open_.delete(file))
    }
    return p
  }

  private static async create(runId: string, file: string) {
    const log = new EventLog(runId, file)
    await mkdir(dirname(file), { recursive: true })
    let raw = ''
    try {
      raw = await readFile(file, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
      await appendFile(file, '', 'utf8') // the log exists from the moment the run exists
    }
    log.count = raw === '' ? 0 : raw.split('\n').filter((l) => l !== '').length
    // A crash can leave a torn line without a newline; start the next event on a fresh line.
    if (raw !== '' && !raw.endsWith('\n')) await appendFile(file, '\n', 'utf8')
    return log
  }

  append(input: FinderEventInput): Promise<LoggedEvent> {
    const event = FinderEvent.parse({ ...input, at: new Date().toISOString() })
    const job = this.queue.then(async () => {
      await appendFile(this.file, JSON.stringify(event) + '\n', 'utf8')
      const logged = { line: this.count++, event }
      bus.emit(this.runId, logged)
      return logged
    })
    this.queue = job.catch(() => {})
    return job
  }
}

/** Subscribe to live events for a run. Returns an unsubscribe function. */
export function subscribe(runId: string, fn: (e: LoggedEvent) => void) {
  bus.on(runId, fn)
  return () => {
    bus.off(runId, fn)
  }
}
