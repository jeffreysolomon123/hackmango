// Icon references and their resolution (spec §4.4). Pure: the caller supplies which
// lucide names and brand slugs exist, so client, server and tests share one resolver.

import type { NodeKind } from './schema.ts'

export type ResolvedIcon = { set: 'lucide' | 'brand'; name: string }

export type IconCatalog = {
  /** kebab-case lucide name, e.g. "circle-dot". */
  hasLucide: (name: string) => boolean
  /** simple-icons slug, e.g. "docker". */
  hasBrand: (slug: string) => boolean
}

/**
 * The lucide names offered to the agent ({{iconList}}). Every name is checked
 * against the installed lucide-react by a test, so this list never ships a broken icon.
 */
export const CURATED_LUCIDE = [
  // flow and steps
  'circle-dot', 'play', 'rocket', 'hammer', 'wrench', 'package', 'boxes', 'box', 'git-branch', 'git-commit-horizontal',
  'git-pull-request', 'git-merge', 'upload', 'download', 'refresh-cw', 'repeat', 'workflow', 'route', 'list-checks', 'funnel',
  'check-check', 'flask-conical', 'scan-search', 'search', 'bug',
  // services and compute
  'server', 'cpu', 'container', 'cloud', 'cloud-upload', 'layers', 'blocks', 'puzzle', 'plug', 'webhook', 'cog', 'settings',
  'terminal', 'code', 'braces', 'square-function', 'binary', 'network', 'radio-tower', 'zap', 'timer', 'clock', 'calendar-clock',
  // data
  'database', 'hard-drive', 'archive', 'file-text', 'files', 'folder', 'table', 'sheet', 'chart-line', 'chart-bar', 'gauge',
  'memory-stick', 'inbox', 'list-ordered',
  // people and clients
  'user', 'users', 'user-check', 'monitor', 'smartphone', 'app-window', 'globe', 'mouse-pointer-click', 'message-square',
  'mail', 'bell', 'send', 'share-2',
  // trust and outcomes
  'shield', 'shield-check', 'lock', 'key-round', 'badge-check', 'eye', 'brain', 'bot', 'lightbulb', 'target', 'flag', 'trophy',
  'link', 'map', 'scale', 'wallet', 'credit-card', 'shopping-cart', 'image', 'video', 'mic', 'languages',
] as const

/** Fallback icon per node kind (spec §4.4 step 3). */
export const KIND_ICON: Record<NodeKind, string> = {
  step: 'circle-dot',
  service: 'box',
  datastore: 'database',
  external: 'globe',
  user: 'user',
  queue: 'layers',
}

/** Loose words the agent tends to use, mapped to a lucide name. */
const LUCIDE_SYNONYMS: Record<string, string> = {
  db: 'database', sql: 'database', storage: 'hard-drive', store: 'database', datastore: 'database', disk: 'hard-drive',
  queue: 'layers', mq: 'layers', stream: 'layers', cache: 'zap', memory: 'memory-stick',
  auth: 'shield-check', login: 'key-round', security: 'shield', secret: 'lock', key: 'key-round',
  person: 'user', human: 'user', customer: 'user', team: 'users', people: 'users',
  web: 'globe', internet: 'globe', http: 'globe', api: 'plug', rest: 'plug', graphql: 'braces',
  browser: 'app-window', frontend: 'monitor', ui: 'monitor', client: 'monitor', desktop: 'monitor', mobile: 'smartphone', phone: 'smartphone',
  deploy: 'rocket', ship: 'rocket', launch: 'rocket', release: 'rocket', build: 'hammer', compile: 'hammer',
  test: 'flask-conical', tests: 'flask-conical', ci: 'workflow', pipeline: 'workflow', repo: 'git-branch', git: 'git-branch', commit: 'git-commit-horizontal',
  vm: 'server', backend: 'server', service: 'box', microservice: 'box', worker: 'cog', job: 'cog', cron: 'calendar-clock', scheduler: 'calendar-clock',
  ai: 'brain', llm: 'brain', model: 'brain', agent: 'bot', ml: 'brain',
  email: 'mail', notify: 'bell', notification: 'bell', alert: 'bell', chat: 'message-square', message: 'message-square',
  file: 'file-text', doc: 'file-text', docs: 'file-text', document: 'file-text', config: 'settings', setting: 'settings',
  analytics: 'chart-line', metrics: 'chart-bar', chart: 'chart-line', monitoring: 'gauge', dashboard: 'gauge', logs: 'list-ordered', log: 'list-ordered',
  payment: 'credit-card', payments: 'credit-card', billing: 'wallet', checkout: 'shopping-cart', cdn: 'globe', dns: 'network', proxy: 'network', gateway: 'network', router: 'route',
  'line-chart': 'chart-line', 'bar-chart': 'chart-bar', filter: 'funnel', 'function-square': 'square-function',
}

/** Common short names for brands, mapped to the simple-icons slug. */
const BRAND_SYNONYMS: Record<string, string> = {
  k8s: 'kubernetes', kube: 'kubernetes', postgres: 'postgresql', pg: 'postgresql', mongo: 'mongodb', node: 'nodedotjs', nodejs: 'nodedotjs',
  next: 'nextdotjs', nextjs: 'nextdotjs', nuxt: 'nuxt', vue: 'vuedotjs', vuejs: 'vuedotjs', js: 'javascript', ts: 'typescript',
  gh: 'github', 'github-actions': 'githubactions', actions: 'githubactions', gcp: 'googlecloud', 'google-cloud': 'googlecloud', firebase: 'firebase',
  tailwind: 'tailwindcss', py: 'python', golang: 'go', rails: 'rubyonrails', dotnet: 'dotnet', 'c-sharp': 'csharp', csharp: 'csharp',
  rabbit: 'rabbitmq', kafka: 'apachekafka', spark: 'apachespark', airflow: 'apacheairflow', es: 'elasticsearch', elastic: 'elasticsearch',
  'claude': 'claude', anthropic: 'anthropic', openai: 'openai', gpt: 'openai', 'hugging-face': 'huggingface', hf: 'huggingface',
  express: 'express', expressjs: 'express', fastapi: 'fastapi', supabase: 'supabase', vercel: 'vercel', netlify: 'netlify', cloudflare: 'cloudflare',
}

/** Normalise to kebab-case: "Circle Dot" / "circle_dot" / "CircleDot" -> "circle-dot". */
export function kebab(s: string) {
  return s
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([a-zA-Z])(\d)/g, '$1-$2')
    .toLowerCase()
    .replace(/[\s_.]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

/** simple-icons' own title -> slug rule: "Next.js" -> "nextdotjs", "C++" -> "cplusplus". */
export function brandSlug(s: string) {
  return s
    .trim()
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/\./g, 'dot')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
}

function parse(ref: string): { prefix: 'lucide' | 'brand' | null; name: string } {
  const m = /^\s*(lucide|brand|brands|si|simple-icons)\s*:\s*(.+)$/i.exec(ref)
  if (!m) return { prefix: null, name: ref }
  return { prefix: m[1].toLowerCase() === 'lucide' ? 'lucide' : 'brand', name: m[2] }
}

function findLucide(name: string, cat: IconCatalog, fuzzy: boolean): string | null {
  if (cat.hasLucide(name)) return name
  if (!fuzzy) return null
  const k = kebab(name)
  if (cat.hasLucide(k)) return k
  const syn = LUCIDE_SYNONYMS[k] ?? LUCIDE_SYNONYMS[k.replace(/-/g, '')]
  if (syn && cat.hasLucide(syn)) return syn
  // "database-icon", "icon-server": drop filler words
  const core = k.replace(/(^|-)(icon|logo|symbol)(-|$)/g, '$1').replace(/^-|-$/g, '')
  if (core !== k) return findLucide(core, cat, true)
  return null
}

function findBrand(name: string, cat: IconCatalog, fuzzy: boolean): string | null {
  if (cat.hasBrand(name)) return name
  if (!fuzzy) return null
  const k = kebab(name)
  const syn = BRAND_SYNONYMS[k] ?? BRAND_SYNONYMS[k.replace(/-/g, '')]
  if (syn && cat.hasBrand(syn)) return syn
  const slug = brandSlug(name)
  if (cat.hasBrand(slug)) return slug
  // "nodejs" -> "nodedotjs", "nextjs" -> "nextdotjs"
  const dotted = slug.replace(/js$/, 'dotjs')
  if (dotted !== slug && cat.hasBrand(dotted)) return dotted
  return null
}

/**
 * Resolve an icon reference. Never returns a broken icon: exact match, then fuzzy
 * (case, hyphens, synonyms) in the named set, then the other set, then the kind fallback.
 */
export function resolveIcon(ref: string | undefined, kind: NodeKind | null, cat: IconCatalog): ResolvedIcon | null {
  const fallback = kind ? ({ set: 'lucide', name: KIND_ICON[kind] } as const) : null
  if (!ref || !ref.trim()) return fallback
  const { prefix, name } = parse(ref)

  const order: ('lucide' | 'brand')[] = prefix === 'brand' ? ['brand', 'lucide'] : ['lucide', 'brand']
  // Exact matches first: in the named set, or in either set when there is no prefix.
  for (const set of prefix ? [prefix] : order) {
    const exact = set === 'lucide' ? findLucide(name, cat, false) : findBrand(name, cat, false)
    if (exact) return { set, name: exact }
  }
  for (const set of order) {
    const hit = set === 'lucide' ? findLucide(name, cat, true) : findBrand(name, cat, true)
    if (hit) return { set, name: hit }
  }
  return fallback
}

/** "lucide:rocket" form of a resolved icon. */
export function iconRef(icon: ResolvedIcon) {
  return `${icon.set}:${icon.name}`
}
