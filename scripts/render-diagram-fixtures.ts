// Visual review loop (spec §10): render every diagram fixture in both themes through
// the app's own PNG export and save them to docs/diagram-fixtures/.
//
//   npm run dev            (in another terminal)
//   npm run diagrams:fixtures [-- --base http://localhost:5173] [-- --only pipeline-dense]

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { FIXTURES } from '../shared/diagrams/fixtures.ts'

const args = process.argv.slice(2)
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const base = arg('base') ?? 'http://localhost:5173'
const only = arg('only')
const outDir = join(process.cwd(), 'docs', 'diagram-fixtures')

type RenderResult = { error?: string; warnings?: { path: string; message: string }[]; width?: number; height?: number; png?: string; svg?: string }

async function main() {
  await mkdir(outDir, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  let failed = false

  for (const name of Object.keys(FIXTURES)) {
    if (only && name !== only) continue
    for (const theme of ['light', 'dark'] as const) {
      await page.goto(`${base}/diagrams/render?fixture=${name}&theme=${theme}`)
      await page.waitForFunction(() => window.__diagram?.ready, null, { timeout: 30_000 })
      const r: RenderResult = await page.evaluate(async () => {
        const d = window.__diagram!
        if (d.error) return { error: d.error }
        return { warnings: d.warnings as RenderResult['warnings'], width: d.width, height: d.height, png: await d.png!(), svg: await d.svg!() }
      })
      if (r.error) {
        failed = true
        console.log(`FAIL ${name} (${theme}): ${r.error}`)
        continue
      }
      const file = join(outDir, `${name}-${theme}.png`)
      await writeFile(file, Buffer.from(r.png!.split(',')[1], 'base64'))
      if (theme === 'light') await writeFile(join(outDir, `${name}.svg`), r.svg!)
      const warn = r.warnings?.length ? `  warnings: ${r.warnings.map((w) => `${w.path}: ${w.message}`).join('; ')}` : ''
      console.log(`ok   ${name} (${theme}) ${r.width}x${r.height}${warn}`)
    }
  }
  await browser.close()
  if (errors.length) {
    console.log(`\nbrowser errors:\n${[...new Set(errors)].join('\n')}`)
    failed = true
  }
  process.exit(failed ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
