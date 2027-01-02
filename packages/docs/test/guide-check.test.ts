// The testing guide's CI step (/guide/testing#in-ci): `clarusjs check` passes on its example app, whose tests sit next
// to the components in src/, so check type-checks them too (#894).
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'

const cli = resolve(import.meta.dirname, '../../clarusjs/src/cli/index.ts')

test('clarusjs check passes on the testing guide\'s app, tests included', () => {
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', '--strict', resolve(import.meta.dirname, 'guide')], { encoding: 'utf8' })
  expect(`${run.stdout}${run.stderr}`.trim()).toBe('No errors.')
  expect(run.status).toBe(0)
}, 60_000)

// #1874 review: getting started's project (/guide/getting-started), its first test included.
test('clarusjs check passes on getting started\'s project, its test included', () => {
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', '--strict', resolve(import.meta.dirname, 'getting-started')], { encoding: 'utf8' })
  expect(`${run.stdout}${run.stderr}`.trim()).toBe('No errors.')
  expect(run.status).toBe(0)
}, 60_000)

// #2172: the tsconfig getting started shows is this project's, and plain tsc (the editor's view) passes on it: process.env
// (Node's types), import.meta.env (Vite's) and a test's x.tscl?render import (.clarusjs/render.d.ts) all typed; a bare x.tscl import needs check, as documented
test('getting started\'s tsconfig is the one shown, and tsc passes with it', () => {
  const dir = resolve(import.meta.dirname, 'getting-started')
  const page = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/getting-started.md'), 'utf8')
  const shown = /```json \[tsconfig\.json\]\n([\s\S]*?)```/.exec(page)![1]
  expect(shown).toBe(readFileSync(resolve(dir, 'tsconfig.json'), 'utf8'))
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', dir], { encoding: 'utf8' }) // writes .clarusjs/
  const tsc = spawnSync(process.execPath, [resolve(import.meta.dirname, '../node_modules/typescript/bin/tsc'), '-p', dir], { encoding: 'utf8' })
  // Plain tsc doesn't know a bare .tscl import (/guide/type-checking: clarusjs check resolves those): the only error allowed
  // tsc ran (#2173 review: a launch that fails prints no diagnostic), and failed only on that import if at all
  expect(tsc.error).toBeUndefined()
  expect(tsc.signal).toBeNull()
  const lines = `${tsc.stdout}${tsc.stderr}`.split('\n')
  const allowed = lines.filter((l) => /error TS2307: Cannot find module '\.\/index\.tscl'/.test(l))
  expect(lines.filter((l) => l.includes('error TS') && !allowed.includes(l))).toEqual([])
  if (tsc.status !== 0) expect(allowed.length).toBeGreaterThan(0)
  expect(lines.filter((l) => l.trim() && !allowed.includes(l))).toEqual([]) // nothing else printed (a crash, a missing compiler)
}, 60_000)
