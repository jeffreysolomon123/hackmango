import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tempDir } from '../test-utils.ts'
import { isInside, PathError, resolveInside } from './paths.ts'

/** A project folder plus a sibling "secret" folder outside it. */
async function setup() {
  const base = await tempDir()
  const project = join(base, 'project')
  const outside = join(base, 'outside')
  await mkdir(join(project, 'src'), { recursive: true })
  await mkdir(outside)
  await writeFile(join(outside, 'secret.txt'), 'nope')
  return { base, project, outside }
}

describe('isInside', () => {
  it('handles equal, nested, parent and sibling-prefix paths', () => {
    const root = `${sep}a${sep}proj`
    expect(isInside(root, root)).toBe(true)
    expect(isInside(root, `${root}${sep}x${sep}y`)).toBe(true)
    expect(isInside(root, `${sep}a`)).toBe(false)
    expect(isInside(root, `${sep}a${sep}proj2`)).toBe(false) // shares a prefix, but is a sibling
    expect(isInside(root, `${root}${sep}..foo`)).toBe(true) // a folder literally named "..foo"
  })
})

describe('resolveInside', () => {
  it('resolves relative paths, including ones that do not exist yet', async () => {
    const { project } = await setup()
    expect(await resolveInside(project, 'src')).toMatch(/src$/)
    expect(await resolveInside(project, 'new/deep/file.json')).toMatch(/file\.json$/)
    expect(await resolveInside(project, '.')).toBeTruthy()
  })

  it('rejects ../ traversal, including disguised forms', async () => {
    const { project } = await setup()
    for (const p of ['..', '../outside/secret.txt', 'src/../../outside', 'src/./../..'])
      await expect(resolveInside(project, p), p).rejects.toBeInstanceOf(PathError)
  })

  it('rejects absolute paths outside the root but allows absolute paths inside it', async () => {
    const { project, outside } = await setup()
    await expect(resolveInside(project, join(outside, 'secret.txt'))).rejects.toBeInstanceOf(PathError)
    await expect(resolveInside(project, join(project, 'src'))).resolves.toMatch(/src$/)
  })

  it('rejects NUL bytes', async () => {
    const { project } = await setup()
    await expect(resolveInside(project, 'src\0/x')).rejects.toBeInstanceOf(PathError)
  })

  it('rejects a link inside the root that points outside it', async () => {
    const { project, outside } = await setup()
    // 'junction' works on Windows without admin rights; the type is ignored elsewhere.
    await symlink(outside, join(project, 'escape'), 'junction')
    await expect(resolveInside(project, 'escape')).rejects.toBeInstanceOf(PathError)
    await expect(resolveInside(project, 'escape/secret.txt')).rejects.toBeInstanceOf(PathError)
    await expect(resolveInside(project, 'escape/not-yet/new.json')).rejects.toBeInstanceOf(PathError)
  })

  it('allows a link that stays inside the root', async () => {
    const { project } = await setup()
    await symlink(join(project, 'src'), join(project, 'alias'), 'junction')
    await expect(resolveInside(project, 'alias')).resolves.toMatch(/src$/)
  })
})
