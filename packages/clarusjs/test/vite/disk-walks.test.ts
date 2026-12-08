// #889: the page and component lists are walked from disk once per folder in a build, and again in dev only after a
// file is added or removed (as the component names, #887).
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'
import { findClarusFiles } from '../../src/vite/build.ts'

vi.mock('../../src/vite/build.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/build.ts')>()
  return { ...m, findClarusFiles: vi.fn(m.findClarusFiles) }
})
import clarusjs from '../../src/vite/plugin.ts'

test('build: each folder is walked once', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-walks-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/my-badge.tscl', '<b><slot /></b>\n')
  for (const n of ['a', 'b', 'c', 'd']) w(`src/pages/${n}.tscl`, `<main><my-badge>${n}</my-badge></main>\n`)
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  vi.mocked(findClarusFiles).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  const dirs = vi.mocked(findClarusFiles).mock.calls.map((c) => c[0])
  const counts = Object.fromEntries([...new Set(dirs)].map((d) => [d.slice(root.length), dirs.filter((x) => x === d).length]))
  // src: the plugin's list, and componentNames()'s own (worked out once, #887). Before: 17 and 13.
  expect(counts).toEqual({ '/src': 2, '/src/pages': 1 })
}, 60_000)

test('a parse is kept while the text and the names object are the same, and redone when the names change', async () => {
  const { parseFile } = await import('../../src/vite/graph.ts')
  const file = resolve(tmpdir(), 'clarus-parse-key/src/pages/x.tscl')
  const text = '<main><my-badge /></main>\n'
  const names = { 'my-badge': '/src/components/my-badge.tscl' }
  const first = parseFile(file, text, names)
  expect(parseFile(file, text, names)).toBe(first)
  const renamed = { 'my-badge': '/src/parts/my-badge.tscl' }
  expect(parseFile(file, text, renamed)).not.toBe(first)
})
