import { describe, expect, it } from 'vitest'
import { CURATED_LUCIDE, KIND_ICON, brandSlug, kebab, resolveIcon } from './icons.ts'
import { realCatalog } from './test-utils.ts'

const r = (ref: string | undefined, kind: Parameters<typeof resolveIcon>[1] = 'service') => resolveIcon(ref, kind, realCatalog)

describe('icon catalog', () => {
  it('every curated lucide name exists in the installed lucide-react', () => {
    const missing = CURATED_LUCIDE.filter((n) => !realCatalog.hasLucide(n))
    expect(missing).toEqual([])
    expect(CURATED_LUCIDE.length).toBeGreaterThanOrEqual(80)
  })

  it('every kind fallback exists', () => {
    for (const name of Object.values(KIND_ICON)) expect(realCatalog.hasLucide(name)).toBe(true)
  })
})

describe('resolveIcon', () => {
  it('exact matches', () => {
    expect(r('lucide:rocket')).toEqual({ set: 'lucide', name: 'rocket' })
    expect(r('brand:docker')).toEqual({ set: 'brand', name: 'docker' })
  })

  it('fuzzy: case, spacing, underscores and PascalCase', () => {
    expect(r('lucide:Circle Dot')).toEqual({ set: 'lucide', name: 'circle-dot' })
    expect(r('lucide:circle_dot')).toEqual({ set: 'lucide', name: 'circle-dot' })
    expect(r('lucide:CircleDot')).toEqual({ set: 'lucide', name: 'circle-dot' })
    expect(r('brand:Next.js')).toEqual({ set: 'brand', name: 'nextdotjs' })
    expect(r('brand:NodeJS')).toEqual({ set: 'brand', name: 'nodedotjs' })
  })

  it('fuzzy: synonyms', () => {
    expect(r('lucide:db')).toEqual({ set: 'lucide', name: 'database' })
    expect(r('lucide:k8s')).toEqual({ set: 'brand', name: 'kubernetes' })
    expect(r('brand:postgres')).toEqual({ set: 'brand', name: 'postgresql' })
    expect(r('lucide:database-icon')).toEqual({ set: 'lucide', name: 'database' })
  })

  it('without a prefix, an exact brand beats a fuzzy lucide synonym', () => {
    expect(r('docker')).toEqual({ set: 'brand', name: 'docker' })
    expect(r('server')).toEqual({ set: 'lucide', name: 'server' })
  })

  it('falls back by kind and never returns a broken icon', () => {
    expect(r('lucide:definitely-not-an-icon', 'datastore')).toEqual({ set: 'lucide', name: 'database' })
    expect(r('brand:nope-nope', 'external')).toEqual({ set: 'lucide', name: 'globe' })
    expect(r(undefined, 'queue')).toEqual({ set: 'lucide', name: 'layers' })
    expect(r('', 'user')).toEqual({ set: 'lucide', name: 'user' })
    // Callouts and chips have no kind: unknown means no icon at all.
    expect(resolveIcon('lucide:nope-nope', null, realCatalog)).toBeNull()
  })

  it('normalisers', () => {
    expect(kebab('CircleDot')).toBe('circle-dot')
    expect(kebab('Gamepad2')).toBe('gamepad-2')
    expect(brandSlug('C++')).toBe('cplusplus')
    expect(brandSlug('Next.js')).toBe('nextdotjs')
  })
})
