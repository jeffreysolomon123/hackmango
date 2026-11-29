// Dummy data. Nothing here is real.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const loadedAt = Date.now()

/** 48h event; the dummy clock is set so 31h 12m remain when the app loads. */
const startsAt = loadedAt - (16 * HOUR + 48 * MINUTE)

export const hackathon = {
  name: 'Example Hackathon 2026',
  theme: 'Tools for local civic resilience',
  durationHours: 48,
  startsAt,
  endsAt: startsAt + 48 * HOUR,
  milestones: [
    { hour: 24, label: 'checkpoint' },
    { hour: 44, label: 'code freeze' },
    { hour: 48, label: 'submit' },
  ],
}

export type Milestone = (typeof hackathon.milestones)[number]

/** The one deadline label every page uses, e.g. "Sun 30 Nov, 14:00". */
export const deadlineLabel = new Date(hackathon.endsAt)
  .toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  .replace(/^(\w+) (\d+ \w+),? /, '$1 $2, ')
