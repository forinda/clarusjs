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
const sheets = (page: string) => [...read(page).matchAll(/<link rel="stylesheet" href="\/(assets\/cl-styles-[^"]+\.css)">/g)].map((m) => m[1]!)

beforeAll(async () => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-page-styles-'))
  w('src/components/promo-box.tscl', '<p>Promo</p>\n<style> h1 { color: red } </style>\n')
  w('src/components/status-badge.tscl', '<i>b</i>\n<style scoped> :scope { color: teal } </style>\n')
  w('src/components/mail-view.tscl', '<p>Mail</p>\n<style> .mail { color: navy } </style>\n')
  w('src/pages/index.tscl', '<main><h1>Home</h1><status-badge /></main>\n')
  w('src/pages/a.tscl', '<main><h1>A</h1><promo-box /><status-badge /></main>\n')
  w('src/pages/b.tscl', '<main><h1>B</h1><status-badge /></main>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()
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
