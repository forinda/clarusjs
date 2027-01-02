// The testing guide's CI step (/guide/testing#in-ci): `clarusjs check` passes on its example app, whose tests sit next
// to the components in src/, so check type-checks them too (#894).
import { spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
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
// (Node's types), import.meta.env (Vite's) and a test's x.tscl?render import (.clarusjs/render.d.ts) all typed, and a bare x.tscl import too, through the modules clarusjs check writes (#2177)
test('getting started\'s tsconfig is the one shown, and tsc passes with it', () => {
  const dir = resolve(import.meta.dirname, 'getting-started')
  const page = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/getting-started.md'), 'utf8')
  const shown = /```json \[tsconfig\.json\]\n([\s\S]*?)```/.exec(page)![1]
  expect(shown).toBe(readFileSync(resolve(dir, 'tsconfig.json'), 'utf8'))
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', dir], { encoding: 'utf8' }) // writes .clarusjs/
  const tsc = spawnSync(process.execPath, [resolve(import.meta.dirname, '../node_modules/typescript/bin/tsc'), '-p', dir], { encoding: 'utf8' })
  // tsc ran (#2173 review: a launch that fails prints no diagnostic) and found nothing: a bare x.tscl import resolves
  // through .clarusjs/virtual (#2177), so there's no exception left
  expect(tsc.error).toBeUndefined()
  expect(tsc.signal).toBeNull()
  expect(`${tsc.stdout}${tsc.stderr}`.trim()).toBe('')
  expect(tsc.status).toBe(0)
}, 60_000)

// #2178 review: the jsconfig getting started shows passes plain tsc on the same project too (its generated modules
// import with a .ts extension). Written next to the tsconfig for the run: a config's paths are relative to it.
test('getting started\'s jsconfig passes tsc', () => {
  const dir = resolve(import.meta.dirname, 'getting-started')
  const page = readFileSync(resolve(import.meta.dirname, '../src/pages/guide/getting-started.md'), 'utf8')
  const shown = /```json \[jsconfig\.json\]\n([\s\S]*?)```/.exec(page)![1]
  const config = resolve(dir, 'jsconfig.shown.json')
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'check', dir], { encoding: 'utf8' }) // writes .clarusjs/
  writeFileSync(config, shown)
  try {
    // --noEmit as well: a config that forgot it must fail here, not write .js files into the fixture
    const tsc = spawnSync(process.execPath, [resolve(import.meta.dirname, '../node_modules/typescript/bin/tsc'), '-p', config, '--noEmit'], { encoding: 'utf8' })
    expect(tsc.error).toBeUndefined()
    expect(`${tsc.stdout}${tsc.stderr}`.trim()).toBe('')
    expect(tsc.status).toBe(0)
  } finally { rmSync(config, { force: true }) }
}, 60_000)
