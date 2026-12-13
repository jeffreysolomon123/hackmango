#!/usr/bin/env node
// The `hackmango` command. Kept to syntax any Node can parse, so an old Node gets a
// clear message instead of a syntax error; the app itself is dist-server/hackmango.js.
var major = Number(process.versions.node.split('.')[0])
if (major < 20) {
  console.error('\n  HackMango needs Node 20 or newer. This is Node ' + process.versions.node + '.')
  console.error('  Get it from https://nodejs.org\n')
  process.exit(1)
}
import('../dist-server/hackmango.js')
