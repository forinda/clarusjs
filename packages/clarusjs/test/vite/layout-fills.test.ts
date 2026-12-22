// #850 P2: a folder layout's own top-level @slot('x') fills go to the innermost layout around it with a slot x, as a
// page's do: a section layout puts its menu in the root shell's sidebar while the page fills the section's crumbs.
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function app(files: Record<string, string>): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-layout-fills-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(resolve(root, path, '..'), { recursive: true })
    writeFileSync(resolve(root, path), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const SHELL = '<!doctype html>\n<html><head><title>T</title></head><body><aside><slot name="sidebar">no menu</slot></aside><main><slot /></main></body></html>\n'

test('#850 P2: a section layout fills the root shell\'s sidebar, the page fills the section\'s crumbs: all render', async () => {
  const root = app({
    'src/pages/+layout.tscl': SHELL,
    'src/pages/docs/+layout.tscl': "@input path: string = ''\n@slot('sidebar') {\n  <nav>Docs menu for {{ path }}</nav>\n}\n<section><p class=\"crumbs\"><slot name=\"crumbs\" /></p><slot /></section>\n",
    'src/pages/docs/intro.tscl': "@slot('crumbs') {\n  Docs / Intro\n}\n<h1>Intro</h1>\n",
    'src/pages/index.tscl': '<h1>Home</h1>\n',
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  const intro = readFileSync(resolve(root, 'dist/client/docs/intro/index.html'), 'utf8')
  expect(intro).toMatch(/<aside>\s*<nav>Docs menu for \/docs\/intro<\/nav>\s*<\/aside>/)
  expect(intro).toMatch(/<p class="crumbs[^"]*">\s*Docs \/ Intro\s*<\/p>/)
  expect(intro).toContain('<h1>Intro</h1>')
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toContain('<aside>no menu</aside>') // outside the section
}, 60_000)

test('#850 P2: a section layout filling a slot no layout around it has fails the build, located, with the closest name', async () => {
  const root = app({
    'src/pages/+layout.tscl': SHELL,
    'src/pages/docs/+layout.tscl': "@slot('sidbar') {\n  <nav>Docs menu</nav>\n}\n<section><slot /></section>\n",
    'src/pages/docs/intro.tscl': '<h1>Intro</h1>\n',
  })
  const build = (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
  await expect(build).rejects.toThrow(/src\/pages\/docs\/\+layout\.tscl:1:1 no layout around this layout has a slot "sidbar": did you mean "sidebar"\? \(src\/pages\/\+layout\.tscl: sidebar\)/)
}, 60_000)
