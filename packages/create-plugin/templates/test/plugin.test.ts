// @kind hooks adapter
import { existsSync } from 'node:fs'
// @end
import { resolve } from 'node:path'
import { checkPlugin } from 'clarusjs/plugin/testing'
import { expect, test } from 'vitest'
import __ID__ from '../src/index.ts'

const site = resolve(import.meta.dirname, 'fixture')

// The plugin rules: shape, name, setup, hostFiles, the seal on dist/client, the same output twice.
test('__NAME__ keeps the plugin rules', async () => {
  await checkPlugin(__ID__(), { site })
})

// @kind hooks adapter
test('__NAME__ writes its files', async () => {
  await checkPlugin(__ID__(), { site })
  // @kind hooks
  expect(existsSync(resolve(site, 'dist/client/__ID__.txt'))).toBe(true)
  // @end
  // @kind adapter
  expect(existsSync(resolve(site, 'dist/client/_host.json'))).toBe(true)
  // @end
})
// @end
