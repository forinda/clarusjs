// #887 P7: Vite resolves the config again for each environment (client, ssr), so the plugin's config hook runs three
// times per build. The later runs reuse the first's component list and client entries, unless a file it read changed or
// src/ lists other files (a build whose config ran without buildApp must not hand its entries to the next).
import { mkdirSync, mkdtempSync, readFileSync, renameSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'

vi.mock('../../src/vite/styles.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/styles.ts')>()
  return { ...m, writeStyles: vi.fn(m.writeStyles) }
})
import { writeStyles } from '../../src/vite/styles.ts'
import clarusjs from '../../src/vite/plugin.ts'

const app = () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-config-memo-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/counter.tscl', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style>\nbutton { color: red }\n</style>\n')
  w('src/pages/index.tscl', '@import Counter from "../components/counter.tscl"\n<Counter />\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return { root, w }
}
const inputs = async (root: string, options = {}) => {
  const builder = await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs(options)] })
  return Object.keys(builder.environments.client!.config.build.rolldownOptions.input as Record<string, string>).sort()
}

test('the config hook\'s per-environment runs reuse the first run\'s work', async () => {
  const { root } = app()
  vi.mocked(writeStyles).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  expect(vi.mocked(writeStyles)).toHaveBeenCalledTimes(1)
}, 30_000)

test('a component added, or a file edited, after a config run without buildApp is seen by the next build', async () => {
  const { root, w } = app()
  expect(await inputs(root)).toContain('src/components/counter')
  // Added under src/.
  w('src/components/clock.tscl', '<script lang="ts">\nlet t = state(0)\n</script>\n<button (click)="t++">{{ t }}</button>\n')
  w('src/pages/clock.tscl', '@import Clock from "../components/clock.tscl"\n<Clock />\n')
  expect(await inputs(root)).toContain('src/components/clock')
  // Edited: the counter loses its state (no longer an island). A later mtime, as a real edit has.
  w('src/components/counter.tscl', '<p>static</p>\n')
  const later = new Date(Date.now() + 5_000)
  utimesSync(resolve(root, 'src/components/counter.tscl'), later, later)
  expect(await inputs(root)).not.toContain('src/components/counter')
  // Renamed (src/ lists other files).
  renameSync(resolve(root, 'src/components/clock.tscl'), resolve(root, 'src/components/timer.tscl'))
  w('src/pages/clock.tscl', '@import Clock from "../components/timer.tscl"\n<Clock />\n')
  expect(await inputs(root)).toEqual(expect.arrayContaining(['src/components/timer']))
  // Other options.
  expect(await inputs(root, { fragments: true })).toContain('cl-nav')
}, 30_000)

test('a file a page source included (addDependency), edited after a config run without buildApp, is seen by the next build', async () => {
  const { root, w } = app()
  // A source whose page is an island or not by the file it includes.
  const included = resolve(root, 'content/body.txt')
  const source = { extension: '.page', toTscl: (_code: string, _file: string, ctx: { addDependency(f: string): void }) => {
    ctx.addDependency(included)
    return readFileSync(included, 'utf8')
  } }
  w('content/body.txt', '<script lang="ts">\nlet n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/doc.page', 'x\n')
  expect(await inputs(root, { sources: [source] })).toContain('src/pages/doc')
  w('content/body.txt', '<p>static</p>\n')
  const later = new Date(Date.now() + 5_000)
  utimesSync(included, later, later)
  expect(await inputs(root, { sources: [source] })).not.toContain('src/pages/doc')
}, 30_000)
