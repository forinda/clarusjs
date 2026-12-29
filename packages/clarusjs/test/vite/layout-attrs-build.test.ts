// #1893: route params and load() data named like attributes (id, hidden, data-*) never land on a layout's root, or on
// the page's own, in a real build (the docs' pattern: a config layout `shell` with one root element).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { unscoped } from '../helpers.ts'

let root = ''
let server: { default: { fetch(r: Request): Promise<Response> } }
const text = async (path: string) => unscoped(await (await server.default.fetch(new Request(`https://x.test${path}`))).text())

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-layout-attrs-'))
  const w = (path: string, t: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), t) }
  w('src/layouts/shell.tscl', '<div class="shell"><header>site</header><main><slot /></main></div>\n')
  w('src/pages/items/[id].tscl', '<article><h1>Item</h1></article>\n')
  w('src/pages/items/[id].load.ts', "export function load({ params }: { params: { id: string } }) { return { hidden: params.id === 'draft', 'data-owner': 'u-123' } }\n")
  w('src/pages/live/[id].tscl', '<script>\n  let n = state(0)\n</script>\n<section><button (click)="n++">{{ n }}</button></section>\n')
  // A page the shell leaves out: no layout, so the page's own root is the outermost element
  w('src/pages/bare/[id].tscl', '<article><h1>Bare</h1></article>\n')
  w('src/pages/bare/[id].load.ts', "export function load() { return { hidden: true, role: 'admin', 'data-owner': 'u-123' } }\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ layouts: [{ layout: '/src/layouts/shell.tscl', exclude: ['/bare/*'] }], routes: { '/*': 'server' } })] })).buildApp()
  server = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
}, 120_000)
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('[id] route param: the config layout\'s root gets no id="42"', async () => {
  const html = await text('/items/42')
  expect(html).toContain('<h1>Item</h1>')
  expect(html).not.toMatch(/<div class="shell"[^>]*\sid=/)
})

test('load() data hidden: true (an item flag) does not hide the whole site shell', async () => {
  const html = await text('/items/draft')
  expect(html).not.toMatch(/<div class="shell"[^>]*\shidden/)
})

test('load() data data-owner never lands on the layout as an attribute', async () => {
  expect(await text('/items/1')).not.toContain('data-owner')
})

test('island page with [id]: the layout\'s root takes no id', async () => {
  const html = await text('/live/7')
  expect(html).not.toMatch(/<div class="shell"[^>]*\sid="7"/)
})

test("a page's own root takes no attributes from its route params or load() data either", async () => {
  const html = await text('/bare/7')
  expect(html).toContain('<article><h1>Bare</h1></article>')
  expect(html).not.toMatch(/hidden|role=|data-owner|id="7"/)
})
