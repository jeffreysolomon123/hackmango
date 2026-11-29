// Dummy demo script, slides and judging data.

export const demoLimitSec = 180

export const script = [
  { title: 'Hook', show: 'Photo of a flooded street, timestamp 07:12', say: 'This street flooded at 7:12. The alert came at 7:52.', sec: 20 },
  { title: 'Problem', show: 'County feed: one reading per hour', say: 'Gauges report hourly. Water does not wait an hour.', sec: 25 },
  { title: 'Live report', show: 'Judge texts "gauge 4.2" to the demo number', say: 'Anyone near a gauge can report it in one text.', sec: 40 },
  { title: 'Map turns', show: 'Three blocks go to high risk on the map', say: 'We fuse it with the county feed and score each block.', sec: 30 },
  { title: 'Alert lands', show: "Judge's phone buzzes with the alert", say: 'Only the blocks at risk get the text. Four minutes, not forty.', sec: 25 },
  { title: 'How it works', show: 'One architecture slide', say: 'Mapline for the map, Relay SMS both ways, 600 lines of glue.', sec: 20 },
  { title: 'Close', show: 'Team slide with the demo number', say: 'Text the number now. It is live until Sunday.', sec: 15 },
]

export const slides = [
  { title: 'Floodline', note: 'Name, one line, demo number' },
  { title: '40 minutes late', note: 'The one statistic' },
  { title: 'Who gets hurt', note: 'Ground-floor renters, low streets' },
  { title: 'Live demo', note: 'Switch to phone + map' },
  { title: 'How it works', note: 'Feed + reports → risk → SMS' },
  { title: 'Built on Mapline and Relay SMS', note: 'Sponsor prize evidence' },
  { title: "What's next", note: 'Languages, more cities' },
  { title: 'Team', note: 'Three names, three roles' },
]

export const backupChecklist = [
  { item: 'Recorded at 1080p, screen + phone in frame', done: true },
  { item: 'Under 3:00', done: false },
  { item: 'Captions burned in', done: false },
  { item: 'Uploaded as unlisted', done: true },
  { item: 'Link pasted in submission form', done: false },
  { item: 'Local copy on the demo laptop', done: true },
]

export const judgeScores = [
  { criterion: 'Impact', weight: 30, score: 8.2, note: 'Clear victim, clear minutes saved.' },
  { criterion: 'Technical execution', weight: 25, score: 6.9, note: 'Risk scoring is a weighted rule; say so before they ask.' },
  { criterion: 'Originality', weight: 20, score: 7.6, note: 'Block-level targeting lands. Name FloodNet first.' },
  { criterion: 'Presentation', weight: 15, score: 5.4, note: 'Script fits (2:55) but the recorded video runs 3:12. Re-record without the pauses.' },
  { criterion: 'Sponsor API use', weight: 10, score: 9.0, note: 'Both sponsors in the core loop.' },
]

export const judgeQuestions = [
  { q: 'How do you stop fake gauge reports?', topic: 'technical', likelihood: 'high' },
  { q: 'How is this different from FloodNet?', topic: 'originality', likelihood: 'high' },
  { q: 'How did you get the 40-minute figure?', topic: 'impact', likelihood: 'medium' },
  { q: 'What does SMS cost at city scale?', topic: 'viability', likelihood: 'medium' },
  { q: 'Who runs this after the weekend?', topic: 'viability', likelihood: 'medium' },
  { q: 'Why would the county share its feed?', topic: 'impact', likelihood: 'low' },
] as const
