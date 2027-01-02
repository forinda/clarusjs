// #2249: clarusjs-docs-versions answers --help and --version anywhere, before it looks for versions.json (it said
// "no versions.json").
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const cli = resolve(import.meta.dirname, '../src/versions-cli.js')
const run = (args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd: mkdtempSync(resolve(tmpdir(), 'clarus-dv-')), encoding: 'utf8' })

test('--help prints the usage; --version the package version; both outside a docs site', () => {
  const help = run(['--help'])
  expect(help.status).toBe(0)
  expect(help.stdout).toContain('clarusjs-docs-versions snapshot <tag>')
  expect(help.stdout).toContain('clarusjs-docs-versions list')
  const version = run(['--version'])
  expect(version.status).toBe(0)
  expect(version.stdout.trim()).toBe(JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')).version)
})
