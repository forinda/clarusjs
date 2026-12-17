// A site without a 404 page builds no 404.html, so hosts answer unknown addresses with their own page
// (Netlify's "Page not found"): the build says so.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

async function build(pages: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-404-'))
  for (const [file, text] of Object.entries(pages)) {
    mkdirSync(resolve(root, 'src/pages', file, '..'), { recursive: true })
    writeFileSync(resolve(root, 'src/pages', file), text)
  }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const warnings: string[] = []
  await (await createBuilder({
    root, configFile: false, plugins: [clarusjs()],
    customLogger: { info() {}, warn: (m: string) => warnings.push(m), warnOnce: (m: string) => warnings.push(m), error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false } as never,
  })).buildApp()
  return warnings.join('\n')
}

test('a site without a 404 page gets a warning naming the file to add', async () => {
  expect(await build({ 'index.tscl': '<p>home</p>\n' })).toMatch(/clarusjs: no 404 page: .*404\.tscl/)
}, 120_000)

test('a site with one gets none', async () => {
  expect(await build({ 'index.tscl': '<p>home</p>\n', '404.tscl': '<p>not found</p>\n' })).not.toMatch(/no 404 page/)
}, 120_000)
