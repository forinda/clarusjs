// #824 P1: a build links each page the CSS of the components it uses, as dev does, not every component's: an unscoped
// <style> in a component one page uses doesn't reach the others. A component no page reaches (a view for render(name))
// keeps its styles on every page, as before. Pages that use the same components share one stylesheet.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

let root = ''
const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
const read = (path: string) => readFileSync(resolve(root, 'dist/client', path), 'utf8')
const sheets = (page: string) => [...read(page).matchAll(/<link rel="stylesheet" href="\/(assets\/cl-styles-[^"]+\.css)" data-cl-c>/g)].map((m) => m[1]!)

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-page-styles-'))
  w('src/components/promo-box.tscl', '<p>Promo</p>\n<style> h1 { color: red } </style>\n')
  w('src/components/status-badge.tscl', '<i>b</i>\n<style scoped> :scope { color: teal } </style>\n')
  w('src/components/mail-view.tscl', '<p>Mail</p>\n<style> .mail { color: navy } </style>\n')
  w('src/pages/index.tscl', '<main><h1>Home</h1><status-badge /></main>\n')
  w('src/pages/a.tscl', '<main><h1>A</h1><promo-box /><status-badge /></main>\n')
  w('src/pages/b.tscl', '<main><h1>B</h1><status-badge /></main>\n')
  // client routes: the shell links every client page's styles, so they share one sheet (each component once)
  w('src/components/blue-title.tscl', '<p>t</p>\n<style> h2 { --t: blue-title } </style>\n')
  w('src/components/red-title.tscl', '<p>t</p>\n<style> h2 { --r: red-title } </style>\n')
  w('src/pages/app/x.tscl', '<main><h2>X</h2><blue-title /><red-title /></main>\n')
  w('src/pages/app/y.tscl', '<main><h2>Y</h2><blue-title /></main>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs({ routes: { '/app/*': 'client' } })] })).buildApp()
}, 120_000)

test('#824 P1: a page links only the styles of the components it uses (and of those no page reaches)', () => {
  const [home] = sheets('index.html')
  const [a] = sheets('a/index.html')
  expect(read(home!)).not.toMatch(/h1\{color:red/)
  expect(read(a!)).toMatch(/h1\{color:red\}/)
  for (const s of [home!, a!]) expect(read(s)).toMatch(/color:teal|#008080/)
  for (const s of [home!, a!]) expect(read(s)).toMatch(/\.mail\{color:navy\}/)
  // same components, same sheet
  expect(sheets('b/index.html')).toEqual([home])
  expect(sheets('index.html')).toHaveLength(1)
})

test('#824 P1 review: client routes share one sheet, so the shell (which links every client page\'s) has each component\'s rules once, in order', () => {
  const [x] = sheets('app/x/index.html')
  expect(sheets('app/x/index.html')).toEqual([x])
  expect(sheets('app/y/index.html')).toEqual([x])
  const css = read(x!)
  expect(css.indexOf('blue-title')).toBeGreaterThan(-1)
  expect(css.lastIndexOf('blue-title')).toBe(css.indexOf('blue-title'))
  expect(css.indexOf('blue-title')).toBeLessThan(css.indexOf('red-title')) // styleOrder: by file name
  // a static page that uses blue-title alone has its own
  expect(sheets('index.html')).not.toEqual([x])
})

test('#824 review: the component stylesheet is marked data-cl-c in the page, whatever assetFileNames calls it', async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-page-styles-names-'))
  const put = (path: string, text: string) => { mkdirSync(resolve(dir, path, '..'), { recursive: true }); writeFileSync(resolve(dir, path), text) }
  put('src/components/promo-box.tscl', '<p>Promo</p>\n<style> h1 { color: red } </style>\n')
  put('src/pages/index.tscl', '<html><head><title>T</title><link rel="stylesheet" href="/cl-styles-brand.css"></head><body><promo-box /></body></html>\n')
  mkdirSync(resolve(dir, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(dir, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root: dir, configFile: false, logLevel: 'silent', plugins: [clarusjs()], build: { rollupOptions: { output: { assetFileNames: 'assets/[hash][extname]' } } } })).buildApp()
  const html = readFileSync(resolve(dir, 'dist/client/index.html'), 'utf8')
  const marked = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)" data-cl-c>/g)].map((m) => m[1]!)
  expect(marked).toHaveLength(1)
  expect(marked[0]).not.toContain('cl-styles')
  expect(readFileSync(resolve(dir, 'dist/client', marked[0]!.slice(1)), 'utf8')).toMatch(/h1\{color:red\}/)
  expect(html).toContain('<link rel="stylesheet" href="/cl-styles-brand.css">') // the layout's own: not marked
}, 120_000)
