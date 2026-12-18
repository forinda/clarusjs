// checkPlugin (experimental): a plugin's own test fails when it breaks the plugin rules, every broken rule listed.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { definePlugin } from '../../src/plugin.ts'
import { checkPlugin } from '../../src/plugin-testing.ts'

function site() {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-check-'))
  mkdirSync(resolve(root, 'src/pages'), { recursive: true })
  writeFileSync(resolve(root, 'src/pages/index.tscl'), '<h1>Home</h1>')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

test('a plugin in the house shape passes', async () => {
  await checkPlugin(definePlugin({ name: 'clarusjs-ok', clarusjs: { setup(ctx) { ctx.hook('pages', (b) => b.writeFile('ok.txt', 'ok')) } } }), { site: site() })
}, 120_000)

test('without a site, it builds a one-page site of its own', async () => {
  await checkPlugin(definePlugin({ name: 'clarusjs-ok', clarusjs: { setup() {} } }))
}, 120_000)

test('shape: not a clarusjs plugin', async () => {
  await expect(checkPlugin({ name: 'x' })).rejects.toThrow(/shape: no clarusjs\.setup/)
})

test('name: unprefixed; a scoped name passes', async () => {
  await expect(checkPlugin(definePlugin({ name: 'thing', clarusjs: { setup() {} } }), { site: site() }))
    .rejects.toThrow(/name: 'thing' should start with clarusjs- or be scoped/)
  await checkPlugin(definePlugin({ name: '@me/thing', clarusjs: { setup() {} } }), { site: site() })
}, 120_000)

test('adapter: hostFiles outside dist/client or with backslashes', async () => {
  const bad = definePlugin({ name: 'clarusjs-bad', clarusjs: { setup(ctx) { ctx.adapter({ id: 'clarusjs-bad', hostFiles: ['../x', '_worker.js\\'] }) } } })
  const error = await checkPlugin(bad, { site: site() }).catch((e: Error) => e)
  expect(String(error)).toMatch(/hostFiles: '\.\.\/x' leaves dist\/client/)
  expect(String(error)).toMatch(/hostFiles: '_worker\.js\\' uses \\, not \//)
}, 120_000)

test('pipeline: an undeclared write in package', async () => {
  const late = definePlugin({ name: 'clarusjs-late', clarusjs: { setup(ctx) { ctx.hook('package', (b) => b.writeFile('index.html', 'x')) } } })
  await expect(checkPlugin(late, { site: site() })).rejects.toThrow(/pipeline: .*changed dist\/client after the build checked it: index\.html/)
}, 120_000)

test('deterministic: output differs between two builds', async () => {
  const clock = definePlugin({ name: 'clarusjs-clock', clarusjs: { setup(ctx) { ctx.hook('pages', (b) => b.writeFile('t.txt', String(Date.now() + Math.random()))) } } })
  await expect(checkPlugin(clock, { site: site() })).rejects.toThrow(/deterministic: t\.txt differs between two builds/)
}, 120_000)

test('idempotent: setup registers different hooks on a second run', async () => {
  let runs = 0
  const growing = definePlugin({ name: 'clarusjs-growing', clarusjs: { setup(ctx) {
    runs++
    for (let i = 0; i < runs; i++) ctx.hook('pages', () => {})
  } } })
  await expect(checkPlugin(growing, { site: site() })).rejects.toThrow(/idempotent: setup registered 1 hook\(s\), then 2/)
}, 120_000)

test('several broken rules are listed together, each with its docs link', async () => {
  const both = definePlugin({ name: 'thing', clarusjs: { setup(ctx) { ctx.adapter({ id: 'thing', hostFiles: ['../x'] }) } } })
  const error = await checkPlugin(both, { site: site() }).catch((e: Error) => e)
  expect(String(error)).toMatch(/clarusjs: thing breaks 2 plugin rules:/)
  expect(String(error)).toMatch(/https:\/\/clarusjs\.com\/reference\/plugins#writing-a-plugin/)
  expect(String(error)).toMatch(/https:\/\/clarusjs\.com\/reference\/plugins#adapters/)
}, 120_000)
