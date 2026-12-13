import { describe, expect, it } from 'vitest'
import { commandFor } from './reveal.ts'

describe('commandFor', () => {
  it('selects the file in Explorer, Finder, or opens its folder on Linux', () => {
    expect(commandFor('C:\\My Projects\\x\\.hackmango\\blueprint\\BLUEPRINT.md', 'win32')).toEqual({
      cmd: 'explorer.exe',
      args: ['/select,"C:\\My Projects\\x\\.hackmango\\blueprint\\BLUEPRINT.md"'],
    })
    expect(commandFor('/Users/a/p/BLUEPRINT.md', 'darwin')).toEqual({ cmd: 'open', args: ['-R', '/Users/a/p/BLUEPRINT.md'] })
    expect(commandFor('/home/a/p/BLUEPRINT.md', 'linux')).toEqual({ cmd: 'xdg-open', args: ['/home/a/p'] })
  })
})
