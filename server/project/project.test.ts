import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ConfigStore, defaultConfigDir } from '../config.ts'
import { tempDir } from '../test-utils.ts'
import { ProjectState } from './project.ts'

describe('the .hackmate to .hackmango rename', () => {
  it('moves a project’s .hackmate folder to .hackmango when the project opens', async () => {
    const home = await tempDir()
    const project = join(home, 'floodalerts')
    await mkdir(join(project, '.hackmate'), { recursive: true })
    await writeFile(join(project, '.hackmate', 'hackathon.json'), '{"name":"CivicHack"}')

    const state = new ProjectState(new ConfigStore(join(home, 'config')), home, 'owner')
    await state.open(project)

    expect(existsSync(join(project, '.hackmate'))).toBe(false)
    expect(await readFile(join(project, '.hackmango', 'hackathon.json'), 'utf8')).toBe('{"name":"CivicHack"}')
  })

  it('leaves both folders alone when .hackmango already exists', async () => {
    const home = await tempDir()
    const project = join(home, 'p')
    await mkdir(join(project, '.hackmate'), { recursive: true })
    await mkdir(join(project, '.hackmango'), { recursive: true })

    await new ProjectState(new ConfigStore(join(home, 'config')), home, 'owner').open(project)

    expect(existsSync(join(project, '.hackmate'))).toBe(true)
    expect(existsSync(join(project, '.hackmango'))).toBe(true)
  })

  it('copies ~/.hackmate to ~/.hackmango once, keeping the old folder', async () => {
    const home = await tempDir()
    await mkdir(join(home, '.hackmate'))
    await writeFile(join(home, '.hackmate', 'config.json'), '{"defaultAgent":"codex"}')

    expect(defaultConfigDir(home)).toBe(join(home, '.hackmango'))
    expect(await readFile(join(home, '.hackmango', 'config.json'), 'utf8')).toBe('{"defaultAgent":"codex"}')
    expect(existsSync(join(home, '.hackmate'))).toBe(true)
  })
})
