// Files the server reads at runtime: prompt templates and mock fixtures.
// This module sits at the top of server/, and is bundled into the top of dist-server/,
// so the same relative path works in both. scripts/build-cli.mjs copies the folders.

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type AssetDir = 'finder/prompts' | 'finder/fixtures' | 'blueprint/prompts'

export const assetDir = (dir: AssetDir) => join(dirname(fileURLToPath(import.meta.url)), dir)
