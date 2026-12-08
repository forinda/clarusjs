// #887/#889: the automatic component names are worked out once per root (a docs build asked 1,428 times, ~13 s CPU),
// and again in dev only after a file is added or removed.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test, vi } from 'vitest'
import { componentNames } from '../../src/vite/libraries.ts'

vi.mock('../../src/vite/libraries.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/libraries.ts')>()
  return { ...m, componentNames: vi.fn(m.componentNames) }
})
import clarusjs from '../../src/vite/plugin.ts'

function app() {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-names-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/my-badge.tscl', '<b><slot /></b>\n')
  for (const n of ['a', 'b', 'c', 'd']) w(`src/pages/${n}.tscl`, `<main><my-badge>${n}</my-badge></main>\n`)
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return { root, w }
}

test('build: the names are worked out once', async () => {
  const { root } = app()
  vi.mocked(componentNames).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  expect(vi.mocked(componentNames).mock.calls.length).toBe(1)
}, 60_000)

test('build: once too when the project is reached through another name for its folder (a symlink; on Windows a short name or backslashes)', async () => {
  const { root: real } = app()
  const root = `${real}-link`
  symlinkSync(real, root, 'junction')
  vi.mocked(componentNames).mockClear()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
  expect(vi.mocked(componentNames).mock.calls.length).toBe(1)
}, 60_000)

test('dev: once, then again after a file is added', async () => {
  const { root, w } = app()
  vi.mocked(componentNames).mockClear()
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  const get = async (path: string) => (await fetch(new URL(path, url))).text()
  try {
    expect(await get('/a')).toContain('<b')
    expect(await get('/b')).toContain('<b')
    const once = vi.mocked(componentNames).mock.calls.length
    expect(once).toBe(1)
    w('src/components/my-tag.tscl', '<i><slot /></i>\n')
    w('src/pages/e.tscl', '<main><my-tag>e</my-tag></main>\n')
    // The watcher hears the files a moment later: ask until the new component renders.
    let html = ''
    for (let i = 0; i < 50 && !html.includes('<i'); i++) {
      html = await get('/e')
      if (!html.includes('<i')) await new Promise((r) => setTimeout(r, 100))
    }
    expect(html).toMatch(/<i[^>]*>e<\/i>/)
  } finally {
    await server.close()
  }
}, 60_000)
