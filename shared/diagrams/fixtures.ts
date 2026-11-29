// Visual and test fixtures (spec §10). Names are generic and invented. The first
// pipeline reproduces only the *structure* of the reference image: 5 steps,
// callouts, chips, a dashed loop and a highlighted final step.

import type { DiagramSpecInput } from './schema.ts'

export const pipelineReference: DiagramSpecInput = {
  version: 1,
  template: 'pipeline',
  title: 'From a push to a live preview',
  subtitle: 'What happens after a teammate pushes a branch: every step runs on its own, in order.',
  nodes: [
    { id: 'push', kind: 'step', icon: 'lucide:git-branch', title: 'Push a branch', subtitle: 'A teammate pushes to the shared repo' },
    { id: 'build', kind: 'step', icon: 'lucide:hammer', title: 'Build the image', subtitle: 'Dependencies and app packed into one image' },
    { id: 'check', kind: 'step', icon: 'lucide:flask-conical', title: 'Run the checks', subtitle: 'Unit tests, types and a browser smoke test' },
    { id: 'stage', kind: 'step', icon: 'lucide:layers', title: 'Stage the release', subtitle: 'An isolated copy with its own database' },
    { id: 'live', kind: 'step', icon: 'lucide:rocket', title: 'Live preview', subtitle: 'A shareable link posted back to the team' },
  ],
  links: [
    { from: 'push', to: 'build', label: 'trigger' },
    { from: 'build', to: 'check', label: 'hand off' },
    { from: 'check', to: 'stage', label: 'promote' },
    { from: 'stage', to: 'live', label: 'route' },
    { from: 'live', to: 'push', label: 'redeploy on push', route: 'loop' },
  ],
  callouts: [
    { onNode: 'build', icon: 'lucide:zap', text: 'Layer cache skips unchanged steps' },
    { onNode: 'check', icon: 'lucide:refresh-cw', text: 'Flaky tests retry once' },
    { onNode: 'stage', icon: 'lucide:shield-check', text: 'Isolated per branch' },
  ],
  chips: [
    { underNode: 'build', items: [{ label: 'Docker', icon: 'brand:docker' }, { label: 'Node 22', icon: 'brand:nodedotjs' }] },
    { underNode: 'check', items: [{ label: 'Vitest', icon: 'brand:vitest' }, { label: 'Playwright' }, { label: 'TypeScript', icon: 'brand:typescript' }] },
    { underNode: 'live', items: [{ label: 'Edge CDN', icon: 'lucide:globe' }, { label: 'Health check', icon: 'lucide:gauge' }] },
  ],
  highlight: 'live',
}

/** Three nodes at every text limit, chips at the 4-item maximum, a short loop. */
export const pipelineLongText: DiagramSpecInput = {
  version: 1,
  template: 'pipeline',
  title: 'How a support request becomes a reviewed answer for the team',
  subtitle: 'Long titles, long subtitles and long labels: everything here is at its maximum length on purpose.',
  nodes: [
    { id: 'intake', kind: 'user', icon: 'lucide:inbox', title: 'Customer writes support', subtitle: 'Email, chat widget and the public help forum' },
    { id: 'triage', kind: 'service', icon: 'lucide:brain', title: 'Automatic triage service', subtitle: 'Classifies urgency, product area and language' },
    { id: 'answer', kind: 'step', icon: 'lucide:badge-check', title: 'Reviewed answer is sent', subtitle: 'A teammate approves the draft before it goes out' },
  ],
  links: [
    { from: 'intake', to: 'triage', label: 'normalise message' },
    { from: 'triage', to: 'answer', label: 'draft and review', style: 'dashed' },
    { from: 'answer', to: 'triage', label: 'reviewer feedback', route: 'loop' },
  ],
  callouts: [{ onNode: 'triage', icon: 'lucide:lock', text: 'Personal data is masked before any model' }],
  chips: [
    { underNode: 'triage', items: [{ label: 'Python', icon: 'brand:python' }, { label: 'FastAPI', icon: 'brand:fastapi' }, { label: 'Postgres', icon: 'brand:postgresql' }, { label: 'Redis', icon: 'brand:redis' }] },
    { underNode: 'answer', items: [{ label: 'Approval queue' }, { label: 'Audit log' }] },
  ],
  highlight: 'answer',
  options: { numbered: true },
}

/** Six nodes, callouts on neighbours (forces staggering), chips everywhere, two loops. */
export const pipelineDense: DiagramSpecInput = {
  version: 1,
  template: 'pipeline',
  title: 'Sensor readings to a daily report',
  subtitle: 'A data flow with two feedback paths.',
  nodes: [
    { id: 'collect', kind: 'step', icon: 'lucide:radio-tower', title: 'Collect', subtitle: 'Field sensors report every minute' },
    { id: 'queue', kind: 'queue', icon: 'lucide:layers', title: 'Buffer', subtitle: 'Holds bursts during outages' },
    { id: 'clean', kind: 'step', icon: 'lucide:funnel', title: 'Clean', subtitle: 'Drops duplicates and outliers' },
    { id: 'store', kind: 'datastore', icon: 'lucide:database', title: 'Store', subtitle: 'One row per reading' },
    { id: 'model', kind: 'service', icon: 'lucide:chart-line', title: 'Forecast', subtitle: 'Next-day demand per site' },
    { id: 'report', kind: 'step', icon: 'lucide:file-text', title: 'Daily report', subtitle: 'Emailed to site leads at 7am' },
  ],
  links: [
    { from: 'collect', to: 'queue', label: 'publish' },
    { from: 'queue', to: 'clean', label: 'consume' },
    { from: 'clean', to: 'store', label: 'write' },
    { from: 'store', to: 'model', label: 'query' },
    { from: 'model', to: 'report', label: 'render' },
    { from: 'clean', to: 'collect', label: 'recalibrate', route: 'loop' },
    { from: 'report', to: 'model', label: 'corrections', route: 'loop' },
  ],
  callouts: [
    { onNode: 'queue', icon: 'lucide:timer', text: 'Keeps 72 hours of readings' },
    { onNode: 'clean', icon: 'lucide:check-check', text: 'Schema checked on every message' },
    { onNode: 'store', icon: 'lucide:hard-drive', text: 'Partitioned by day' },
  ],
  chips: [
    { underNode: 'collect', items: [{ label: 'MQTT' }] },
    { underNode: 'queue', items: [{ label: 'Kafka', icon: 'brand:apachekafka' }] },
    { underNode: 'clean', items: [{ label: 'Python', icon: 'brand:python' }, { label: 'Pandas', icon: 'brand:pandas' }] },
    { underNode: 'store', items: [{ label: 'TimescaleDB' }] },
    { underNode: 'model', items: [{ label: 'scikit-learn', icon: 'brand:scikitlearn' }] },
    { underNode: 'report', items: [{ label: 'Email', icon: 'lucide:mail' }, { label: 'PDF' }] },
  ],
  highlight: 'report',
}

/** A web product with three groups, a datastore, a cache, a queue and external APIs. */
export const systemWebApp: DiagramSpecInput = {
  version: 1,
  template: 'system',
  title: 'Booking app architecture',
  subtitle: 'Browser to database, with the two outside services it depends on.',
  groups: [
    { id: 'client', label: 'Client' },
    { id: 'backend', label: 'Backend' },
    { id: 'data', label: 'Data' },
  ],
  nodes: [
    { id: 'visitor', kind: 'user', title: 'Visitor', subtitle: 'Books a table on any device' },
    { id: 'web', kind: 'service', icon: 'brand:react', title: 'Web app', subtitle: 'Single-page app', group: 'client' },
    { id: 'api', kind: 'service', icon: 'lucide:server', title: 'API server', subtitle: 'REST, validates every request', group: 'backend' },
    { id: 'auth', kind: 'service', icon: 'lucide:shield-check', title: 'Auth', subtitle: 'Sessions and roles', group: 'backend' },
    { id: 'worker', kind: 'service', icon: 'lucide:cog', title: 'Worker', subtitle: 'Sends confirmations', group: 'backend' },
    { id: 'jobs', kind: 'queue', title: 'Job queue', subtitle: 'Retries failed sends', group: 'backend' },
    { id: 'db', kind: 'datastore', icon: 'brand:postgresql', title: 'Bookings DB', subtitle: 'Tables, slots, guests', group: 'data' },
    { id: 'cache', kind: 'datastore', icon: 'brand:redis', title: 'Cache', subtitle: 'Open slots per venue', group: 'data' },
    { id: 'pay', kind: 'external', icon: 'brand:stripe', title: 'Payments API', subtitle: 'Deposits and refunds' },
    { id: 'mail', kind: 'external', icon: 'lucide:mail', title: 'Email provider' },
  ],
  links: [
    { from: 'visitor', to: 'web', label: 'opens' },
    { from: 'web', to: 'api', label: 'HTTPS' },
    { from: 'api', to: 'auth', label: 'verify' },
    { from: 'api', to: 'db', label: 'read/write' },
    { from: 'api', to: 'cache', label: 'lookup', style: 'dashed' },
    { from: 'api', to: 'jobs', label: 'enqueue' },
    { from: 'jobs', to: 'worker' },
    { from: 'worker', to: 'mail', label: 'send' },
    { from: 'api', to: 'pay', label: 'charge' },
  ],
  callouts: [{ onNode: 'auth', icon: 'lucide:timer', text: 'Sessions expire after 30 minutes' }],
  chips: [{ underNode: 'api', items: [{ label: 'Node', icon: 'brand:nodedotjs' }, { label: 'Express', icon: 'brand:express' }] }],
  highlight: 'web',
}

/** Top-to-bottom layout with side callouts and chips, two-way links. */
export const systemLocalTool: DiagramSpecInput = {
  version: 1,
  template: 'system',
  title: 'A local-first coding assistant',
  subtitle: 'Everything runs on the developer machine except the model.',
  groups: [{ id: 'machine', label: 'Developer machine' }],
  nodes: [
    { id: 'dev', kind: 'user', title: 'Developer' },
    { id: 'ui', kind: 'service', icon: 'lucide:app-window', title: 'Browser UI', subtitle: 'Runs on localhost', group: 'machine' },
    { id: 'server', kind: 'service', icon: 'lucide:server', title: 'Local server', subtitle: 'Binds to 127.0.0.1 only', group: 'machine' },
    { id: 'cli', kind: 'service', icon: 'lucide:terminal', title: 'Agent CLI', subtitle: 'Read-only tools', group: 'machine' },
    { id: 'files', kind: 'datastore', icon: 'lucide:folder', title: 'Project folder', subtitle: 'State in a hidden folder', group: 'machine' },
    { id: 'model', kind: 'external', icon: 'lucide:brain', title: 'Model API' },
  ],
  links: [
    { from: 'dev', to: 'ui', label: 'uses' },
    { from: 'ui', to: 'server', label: 'events', bidirectional: true },
    { from: 'server', to: 'cli', label: 'spawn' },
    { from: 'server', to: 'files', label: 'atomic write' },
    { from: 'cli', to: 'model', label: 'prompt', bidirectional: true },
  ],
  callouts: [{ onNode: 'cli', icon: 'lucide:lock', text: 'No shell, no write tools' }],
  chips: [{ underNode: 'server', items: [{ label: 'Express', icon: 'brand:express' }, { label: 'Zod' }, { label: 'SSE' }] }],
  highlight: 'ui',
  options: { direction: 'TB' },
}

/** An event-driven backend: fan-out, a cycle, dashed links, no highlight, dark theme. */
export const systemEvents: DiagramSpecInput = {
  version: 1,
  template: 'system',
  title: 'Order events',
  subtitle: 'One order fans out to three consumers.',
  groups: [
    { id: 'ingest', label: 'Ingest' },
    { id: 'consumers', label: 'Consumers' },
  ],
  nodes: [
    { id: 'shop', kind: 'external', icon: 'lucide:shopping-cart', title: 'Storefront' },
    { id: 'gateway', kind: 'service', icon: 'lucide:network', title: 'Webhook gateway', subtitle: 'Checks signatures', group: 'ingest' },
    { id: 'bus', kind: 'queue', title: 'Event bus', subtitle: 'At-least-once delivery', group: 'ingest' },
    { id: 'stock', kind: 'service', icon: 'lucide:boxes', title: 'Stock', subtitle: 'Reserves items', group: 'consumers' },
    { id: 'invoice', kind: 'service', icon: 'lucide:file-text', title: 'Invoicing', subtitle: 'Creates the invoice', group: 'consumers' },
    { id: 'notify', kind: 'service', icon: 'lucide:bell', title: 'Notifications', group: 'consumers' },
    { id: 'ledger', kind: 'datastore', icon: 'lucide:database', title: 'Ledger', subtitle: 'Append-only' },
  ],
  links: [
    { from: 'shop', to: 'gateway', label: 'webhook' },
    { from: 'gateway', to: 'bus', label: 'publish' },
    { from: 'bus', to: 'stock' },
    { from: 'bus', to: 'invoice' },
    { from: 'bus', to: 'notify', style: 'dashed' },
    { from: 'invoice', to: 'ledger', label: 'append' },
    { from: 'stock', to: 'bus', label: 'out of stock', style: 'dashed' },
  ],
  options: { theme: 'dark', direction: 'LR' },
}

export const FIXTURES = {
  'pipeline-reference': pipelineReference,
  'pipeline-long-text': pipelineLongText,
  'pipeline-dense': pipelineDense,
  'system-web-app': systemWebApp,
  'system-local-tool': systemLocalTool,
  'system-events': systemEvents,
} as const satisfies Record<string, DiagramSpecInput>

export type FixtureName = keyof typeof FIXTURES
