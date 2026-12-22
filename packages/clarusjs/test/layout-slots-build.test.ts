// #850·1: a page's top-level @slot fills reach the layout that has each slot, in a real build: the root shell's
// sidebar and the section layout's crumbs, from one page. A fill no layout has fails the build, located.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../src/vite/plugin.ts'
import { unscoped } from './helpers.ts'

function app(page: string): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-layout-slots-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/+layout.tscl', '<div class="shell"><aside><slot name="sidebar">no sidebar</slot></aside><slot /></div>\n')
  w('src/pages/docs/+layout.tscl', '<section><nav><slot name="crumbs" /></nav><slot /></section>\n')
  w('src/pages/docs/intro.tscl', page)
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const build = async (root: string) => (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs()] })).buildApp()

test('a page fills its root shell\'s sidebar and its section layout\'s crumbs: both render', async () => {
  const root = app("@slot('sidebar') {<p>docs sidebar</p>}\n@slot('crumbs') {<p>Docs / Intro</p>}\n<h1>Intro</h1>\n")
  await build(root)
  const html = unscoped(readFileSync(resolve(root, 'dist/client/docs/intro/index.html'), 'utf8'))
  expect(html).toContain('<div class="shell"><aside><p>docs sidebar</p></aside><section><nav><p>Docs / Intro</p></nav><h1>Intro</h1></section></div>')
}, 120_000)

test('a fill no layout has fails the build where it is, with each layout\'s slots', async () => {
  const root = app("<h1>Intro</h1>\n@slot('sidbar') {<p>x</p>}\n")
  await expect(build(root)).rejects.toThrow(/src\/pages\/docs\/intro\.tscl:2:1 no layout of this page has a slot "sidbar": did you mean "sidebar"\? \(src\/pages\/\+layout\.tscl: sidebar; src\/pages\/docs\/\+layout\.tscl: crumbs\)/)
}, 120_000)
