// The testing guide's CI step (/guide/testing#in-ci): `clarusjs check` passes on its example app, whose tests sit next
// to the components in src/, so check type-checks them too (#894).
import { spawnSync } from 'node:child_process'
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
