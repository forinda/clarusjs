// #889: the page and component lists are walked from disk once per folder in a build, and again in dev only after a
// file is added or removed (as the component names, #887).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { relative, resolve, sep } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test, vi } from 'vitest'
import { findClarusFiles } from '../../src/vite/build.ts'

vi.mock('../../src/vite/build.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/build.ts')>()
  return { ...m, findClarusFiles: vi.fn(m.findClarusFiles) }
})
import clarusjs from '../../src/vite/plugin.ts'

async function walks(link: boolean) {
  const made = mkdtempSync(resolve(tmpdir(), 'clarus-walks-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(made, path, '..'), { recursive: true }); writeFileSync(resolve(made, path), text) }
  w('src/components/my-badge.tscl', '<b><slot /></b>\n')
  for (const n of ['a', 'b', 'c', 'd']) w(`src/pages/${n}.tscl`, `<main><my-badge>${n}</my-badge></main>\n`)
  mkdirSync(resolve(made, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(made, 'node_modules/clarusjs'), 'junction')
  // Reached through another name for its folder: a symlink here; on Windows a short name (RUNNER~1) or backslashes.
  const root = link ? `${made}-link` : made
  if (link) symlinkSync(made, root, 'junction')
  vi.mocked(findClarusFiles).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  // Counted by folder, however it was spelled.
  const at = (d: string) => relative(realpathSync(made), realpathSync(d)).split(sep).join('/')
  const dirs = vi.mocked(findClarusFiles).mock.calls.map((c) => at(c[0]))
  // The pages still come out at their routes, whichever spelling walked the folder first.
  for (const n of ['a', 'b', 'c', 'd']) expect(readdirSync(resolve(made, 'dist/client', n))).toContain('index.html')
  return Object.fromEntries([...new Set(dirs)].map((d) => [d, dirs.filter((x) => x === d).length]))
}

// src: the plugin's list, and componentNames()'s own (worked out once, #887). Before: 17 and 13.
test('build: each folder is walked once', async () => {
  expect(await walks(false)).toEqual({ src: 2, 'src/pages': 1 })
}, 60_000)

test('build: once too when the project is reached through another name for its folder', async () => {
  expect(await walks(true)).toEqual({ src: 2, 'src/pages': 1 })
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

test('real paths are kept until a file is added or removed, then read again (a symlink moved)', async () => {
  const { real, forgetReal } = await import('../../src/vite/shared.ts')
  const { renameSync, realpathSync } = await import('node:fs')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-real-'))
  mkdirSync(resolve(dir, 'a')); mkdirSync(resolve(dir, 'b'))
  symlinkSync(resolve(dir, 'a'), resolve(dir, 'link'), 'junction')
  expect(real(resolve(dir, 'link'))).toBe(realpathSync.native(resolve(dir, 'a')))
  renameSync(resolve(dir, 'link'), resolve(dir, 'old'))
  symlinkSync(resolve(dir, 'b'), resolve(dir, 'link'), 'junction')
  expect(real(resolve(dir, 'link'))).toBe(realpathSync.native(resolve(dir, 'a'))) // kept
  forgetReal()
  expect(real(resolve(dir, 'link'))).toBe(realpathSync.native(resolve(dir, 'b')))
})

test('a second buildApp() on the same builder sees a component added since the first', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-rebuild-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<main><my-tag>x</my-tag></main>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const builder = await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })
  await builder.buildApp()
  w('src/components/my-tag.tscl', '<i class="tag"><slot /></i>\n')
  await builder.buildApp()
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toContain('class="tag')
}, 60_000)

test("layoutWarnings' <html> check keeps a layout's parse with its names, not a names-less one in its place", async () => {
  const { parseFile, layoutWarnings } = await import('../../src/vite/graph.ts')
  const { PAGES } = await import('../../src/server/folders.ts')
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-parse-html-'))
  const layout = resolve(root, 'src/layouts/main.tscl')
  const page = resolve(root, 'src/pages/index.tscl')
  const text = '<html><body><my-badge /><slot /></body></html>\n'
  const names = { 'my-badge': '/src/components/my-badge.tscl' }
  const sources: Record<string, string> = { [layout]: text, [page]: '<main>hi</main>\n' }
  const files = {
    find: () => [], folders: PAGES, pages: () => [page], layouts: () => ['/src/layouts/main.tscl'],
    names: () => names, read: (file: string) => sources[file]!, components: () => [],
  } as unknown as Parameters<typeof layoutWarnings>[1]
  const first = parseFile(layout, text, names)
  layoutWarnings(root, files, [{ layout: '/src/layouts/main.tscl' }])
  expect(parseFile(layout, text, names)).toBe(first)
})
