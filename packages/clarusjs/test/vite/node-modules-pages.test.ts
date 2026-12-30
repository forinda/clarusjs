// #2087: a page folder inside an installed package (node_modules/<pkg>/…), a real folder or one pnpm links from
// elsewhere, is built at its prefix: it used to be read and then dropped, silently.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
function write(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
}
function app(linked: boolean): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-nm-pages-'))
  write(root, { 'package.json': JSON.stringify({ name: 'site', version: '1.0.0', type: 'module' }), 'src/pages/index.tscl': '<h1>Home</h1>' })
  const pkg = { 'package.json': JSON.stringify({ name: 'shared-pages', version: '1.0.0' }), 'pages/hello.tscl': '<h1>Hello from a package</h1>', 'pages/note.note': 'A note from a package', 'pages/+layout.tscl': '<div class="pkg-layout"><slot /></div>' }
  if (linked) {
    const elsewhere = mkdtempSync(resolve(tmpdir(), 'clarus-nm-pkg-'))
    write(elsewhere, pkg)
    mkdirSync(resolve(root, 'node_modules'), { recursive: true })
    symlinkSync(elsewhere, resolve(root, 'node_modules/shared-pages'), 'junction')
  } else write(resolve(root, 'node_modules/shared-pages'), pkg)
  write(resolve(root, 'node_modules/app-only'), { 'package.json': JSON.stringify({ name: 'app-only', version: '1.0.0' }), 'badge.tscl': '<b>badge</b>' })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
// A page source's file too (the docs site's Markdown, #2076): Vite reads a linked package at its real path
// that imports a package of the app's, as a Markdown page imports the docs theme: not the linked package's own
const note = { extension: '.note', toTscl: (code: string) => `@import app-badge from 'app-only/badge.tscl'\n<p>${code.trim()} <app-badge /></p>\n` }
const pages = [{ dir: 'src/pages' }, { dir: 'node_modules/shared-pages/pages', prefix: '/shared' }]
const build = async (root: string) => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ pages, sources: [note] })] })).buildApp()

for (const linked of [false, true]) {
  test(`#2087 pages in node_modules/<pkg>/… are built at their prefix (${linked ? 'a linked package' : 'a real folder'})`, async () => {
    const root = app(linked)
    await build(root)
    expect(existsSync(resolve(root, 'dist/client/index.html'))).toBe(true)
    expect(readFileSync(resolve(root, 'dist/client/shared/hello/index.html'), 'utf8')).toContain('>Hello from a package</h1>')
    // and wrapped in its folder's layout (#2088 review)
    expect(readFileSync(resolve(root, 'dist/client/shared/hello/index.html'), 'utf8')).toContain('pkg-layout')
    expect(readFileSync(resolve(root, 'dist/client/shared/note/index.html'), 'utf8')).toContain('pkg-layout')
    expect(readFileSync(resolve(root, 'dist/client/shared/note/index.html'), 'utf8')).toMatch(/>A note from a package <b[^>]*>badge<\/b><\/p>/)
  }, 120_000)
}

test('#2087 and served by the dev server', async () => {
  const root = app(true)
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs({ pages, sources: [note] })] })
  await server.listen()
  try {
    const res = await fetch(new URL('/shared/hello', server.resolvedUrls!.local[0]!))
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('>Hello from a package</h1>')
    expect(html).toContain('pkg-layout')
    expect(await (await fetch(new URL('/shared/note', server.resolvedUrls!.local[0]!))).text()).toMatch(/>A note from a package <b[^>]*>badge<\/b><\/p>/)
  } finally {
    await server.close()
  }
}, 60_000)
