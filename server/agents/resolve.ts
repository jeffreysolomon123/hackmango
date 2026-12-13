// Finding an agent CLI on PATH, and the model-tier mapping shared by the
// non-Claude adapters.

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { AgentCallError } from './types.ts'

const execFileP = promisify(execFile)

export type CliCommand = { command: string; prefixArgs: string[]; shell: boolean }

/**
 * Finds an executable. Native installs are .exe (spawned directly); npm installs on
 * Windows are .cmd, which needs a shell. Adapter args never contain spaces or quotes,
 * so that is safe. `envVar` (e.g. CODEX_PATH) overrides.
 */
export async function resolveCommand(name: string, envVar: string): Promise<CliCommand> {
  const override = process.env[envVar]
  if (override) return { command: override, prefixArgs: [], shell: /\.(cmd|bat)$/i.test(override) }
  if (process.platform !== 'win32') return { command: name, prefixArgs: [], shell: false }
  try {
    const { stdout } = await execFileP('where', [name], { windowsHide: true })
    const hits = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    const exe = hits.find((h) => /\.exe$/i.test(h))
    if (exe) return { command: exe, prefixArgs: [], shell: false }
    if (hits[0]) return { command: hits[0], prefixArgs: [], shell: true }
  } catch {
    /* not on PATH */
  }
  return { command: name, prefixArgs: [], shell: true }
}

export const execCli = (cmd: CliCommand, args: string[], timeout = 15_000) =>
  execFileP(cmd.command, [...cmd.prefixArgs, ...args], { timeout, windowsHide: true, shell: cmd.shell })

/** Model ids per tier for one agent; an empty string means "the CLI's own default". */
export type TierModels = { cheap: string; standard: string; strong: string }

/**
 * The pipeline asks for Claude names (haiku / sonnet / opus, or full claude-* ids,
 * from config.models). Other agents map those to their own tier, so one config
 * drives every agent. Anything else is taken as that agent's own model id.
 */
export function mapModel(model: string | undefined, tiers: TierModels): string | null {
  if (!model) return tiers.standard || null
  const m = model.toLowerCase()
  let picked: string = model
  if (/haiku/.test(m)) picked = tiers.cheap
  else if (/opus/.test(m)) picked = tiers.strong
  else if (/sonnet|^claude/.test(m)) picked = tiers.standard
  if (!picked) return null
  if (!/^[\w.:-]+$/.test(picked)) throw new AgentCallError('other', `Invalid model name: ${picked}`)
  return picked
}
