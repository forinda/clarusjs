import { resolve } from 'node:path'
import { checkPlugin } from 'clarusjs/plugin/testing'
import { test } from 'vitest'
import notes from '../src/index.ts'

const site = resolve(import.meta.dirname, 'fixture')

// The plugin rules: shape, name, setup, hostFiles, the seal on dist/client, the same output twice.
test('clarusjs-notes keeps the plugin rules', async () => {
  await checkPlugin(notes(), { site })
})
