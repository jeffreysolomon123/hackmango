// Dummy conversation, loaded from the chat empty state to preview the design.

import type { ChatMessage } from '../pages/chat-types'

export const sampleThread: ChatMessage[] = [
  { id: 's1', role: 'user', text: 'Add a /report endpoint that accepts SMS readings like "gauge 4.2" and stores them.', at: '12:44' },
  { id: 's2', role: 'tool', text: 'Read src/server.ts · Read src/db/schema.ts · Searched "gauge" (3 files)', at: '12:44' },
  {
    id: 's3',
    role: 'agent',
    at: '12:45',
    text: 'Added `POST /report`. It parses the reading, finds the nearest gauge within 200m, and stores it with the sender\'s number hashed.\n\n```ts\napp.post(\'/report\', async (req, res) => {\n  const match = /gauge\\s+(\\d+(\\.\\d+)?)/i.exec(req.body.Body ?? \'\')\n  if (!match) return res.status(422).send(\'Reply with: gauge 4.2\')\n  const level = Number(match[1])\n  const gauge = await nearestGauge(req.body.FromLat, req.body.FromLng, 200)\n  await db.readings.insert({ gauge: gauge.id, level, from: hash(req.body.From) })\n  res.send(`Thanks. Gauge ${gauge.name}: ${level}m recorded.`)\n})\n```\n\nRun `npm test` to check the parser; I added 6 cases.',
  },
  { id: 's4', role: 'tool', text: 'Edited src/server.ts (+18) · Created src/report.test.ts (+41)', at: '12:45' },
]
