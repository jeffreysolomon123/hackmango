// Dummy intake data for "Example Hackathon 2026". Nothing here is real.

import { deadlineLabel } from './hackathon'

export const intake = {
  url: 'https://example-hackathon.dev/2026/rules',
  parsedAt: '11:32',
  pagesRead: 4,
  name: 'Example Hackathon 2026',
  theme: 'Tools for local civic resilience',
  themeDetail:
    'Build something a city, neighbourhood or volunteer group could use during the next flood, heatwave or outage. Working software beats slides.',
  deadline: deadlineLabel,
  hoursTotal: 48,
  hoursAvailable: 31,
  teamSize: 3,
  demoLimit: '3:00',
  criteria: [
    { name: 'Impact', weight: 30, note: 'Who is helped, how much, how soon.' },
    { name: 'Technical execution', weight: 25, note: 'Does it work end to end, live.' },
    { name: 'Originality', weight: 20, note: 'Not a reskin of an existing tool.' },
    { name: 'Presentation', weight: 15, note: 'Clear demo within the time limit.' },
    { name: 'Sponsor API use', weight: 10, note: 'Meaningful, not a logo on a slide.' },
  ],
  sponsors: [
    { name: 'Mapline', offers: 'Vector tiles, geocoding API', credits: '$500 credits per team' },
    { name: 'Relay SMS', offers: 'Two-way SMS gateway', credits: '10,000 free messages' },
    { name: 'Openfeed Data', offers: 'Open civic datasets API', credits: 'Free tier' },
  ],
  prizes: [
    { name: 'Grand prize', amount: 10_000, sponsor: null },
    { name: 'Best use of Mapline', amount: 2_500, sponsor: 'Mapline' },
    { name: 'Best use of Relay SMS', amount: 2_000, sponsor: 'Relay SMS' },
    { name: 'Community choice', amount: 1_000, sponsor: null },
  ],
}

export const intakeSteps = [
  { label: 'Paste URL', status: 'done' as const },
  { label: 'Review details', status: 'done' as const },
  { label: 'Confirm hours', status: 'done' as const },
  { label: 'Start miner', status: 'done' as const },
]
