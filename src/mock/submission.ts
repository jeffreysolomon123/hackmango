// Dummy submission checks and drafts.

export const checks = [
  { name: 'Repository is public and loads', pass: true, detail: 'github.com/example/floodline · 200 OK' },
  { name: 'All links tested', pass: true, detail: '4 of 4 respond' },
  { name: 'Demo video under 3:00', pass: false, detail: 'Recorded cut is 3:12; script is 2:55', fix: 'Re-record' },
  { name: 'Required fields filled', pass: false, detail: '"Team members" and "Built with" are empty', fix: 'Fill 2 fields' },
  { name: 'Sponsor usage section', pass: true, detail: 'Mentions Mapline and Relay SMS with specifics' },
  { name: 'License file present', pass: true, detail: 'MIT' },
]

export const drafts = [
  { label: 'Project name', limit: 40, text: 'Floodline' },
  { label: 'Tagline', limit: 80, text: 'Street-level flood alerts, minutes after the water rises.' },
  {
    label: 'Description',
    limit: 600,
    text: 'County river gauges report once an hour, so flood alerts reach residents about 40 minutes after the water does. Floodline lets anyone near a gauge text in a reading, fuses those readings with the county feed, scores flood risk per block and texts only the blocks at risk. In our test run, alerts landed 4 minutes after the first report.',
  },
  {
    label: 'How we used sponsor tech',
    limit: 400,
    text: 'Mapline: vector tiles for the risk map and geocoding to turn report locations into blocks. Relay SMS: inbound readings ("gauge 4.2") and outbound alerts, both in the core loop. Openfeed Data: not used.',
  },
]

export const activity = [
  { t: '12:41', text: 'Strategist drafted the rubric mapping', who: 'agent' },
  { t: '12:17', text: 'Problem Miner ranked 6 problems from 14 sources', who: 'agent' },
  { t: '12:09', text: 'You shortlisted #1 and #3', who: 'you' },
  { t: '11:32', text: 'Intake parsed the rules page: 5 criteria, 4 prizes', who: 'agent' },
  { t: '11:30', text: 'Opened floodline', who: 'you' },
]
