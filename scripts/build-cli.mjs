// Bundles the server and the `hackmango` command into one file, dist-server/hackmango.js,
// with every dependency inlined: the published package installs nothing else. Also
// bundles the postinstall welcome screen, dist-server/postinstall.js.
import { build } from 'esbuild'
import { cpSync, readFileSync, rmSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  define: { __HACKMANGO_VERSION__: JSON.stringify(version) },
  // Express and friends are CommonJS and require() Node built-ins.
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  logLevel: 'info',
}

await build({ ...shared, entryPoints: ['server/cli.ts'], outfile: 'dist-server/hackmango.js' })
// Prompt templates and mock fixtures are read at runtime (server/assets.ts), so they ship beside the bundle.
for (const dir of ['finder/prompts', 'finder/fixtures', 'blueprint/prompts']) {
  rmSync(`dist-server/${dir}`, { recursive: true, force: true })
  cpSync(`server/${dir}`, `dist-server/${dir}`, { recursive: true })
}
// The welcome screen after a global install (bin/postinstall.js). Needs nothing from Express.
await build({ ...shared, entryPoints: ['server/postinstall.ts'], outfile: 'dist-server/postinstall.js', banner: {} })
