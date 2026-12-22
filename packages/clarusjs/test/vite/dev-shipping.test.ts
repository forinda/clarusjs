// #889 P5: in dev, the packages that ship components come from the app's dependencies, not from reading (and
// converting) every page before the server starts. A package's component still renders, and its own component
// dependency is found too.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import { shippingPackages } from '../../src/vite/libraries.ts'

let root = ''
const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
const pkg = (name: string, extra: object = {}) => JSON.stringify({ name, version: '1.0.0', type: 'module', exports: { './*': './*' }, ...extra })

beforeAll(() => {
  root = mkdtempSync(resolve(tmpdir(), 'clarus-dev-shipping-'))
  w('package.json', JSON.stringify({ name: 'app', private: true, dependencies: { 'fake-cards': '1.0.0', 'plain-lib': '1.0.0' } }))
  // a component package whose card uses another package's badge (a dependency of its own, not the app's)
  w('node_modules/fake-cards/package.json', pkg('fake-cards', { dependencies: { 'fake-badge': '1.0.0' } }))
  // its script imports TypeScript, which Node won't load from node_modules: the server bundles the package
  w('node_modules/fake-cards/card.tscl', "@import badge from 'fake-badge/badge.tscl'\n<script lang=\"ts\">\n  import { label } from 'fake-cards/label.ts'\n</script>\n<article><badge /><slot /> {{ label }}</article>\n")
  w('node_modules/fake-cards/label.ts', "export const label: string = 'from the package'\n")
  w('node_modules/fake-cards/node_modules/fake-badge/package.json', pkg('fake-badge'))
  w('node_modules/fake-cards/node_modules/fake-badge/badge.tscl', '<b>new</b>\n')
  w('node_modules/plain-lib/package.json', pkg('plain-lib'))
  w('node_modules/plain-lib/index.js', 'export const x = 1\n')
  w('src/pages/index.tscl', "@import card from 'fake-cards/card.tscl'\n<main><card>hello</card></main>\n")
  w('src/pages/notes.note', 'a note\n')
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
})

test('shippingPackages: the dependencies that ship components, and theirs; not the others', () => {
  const found = shippingPackages(root)
  expect([...new Set(found.map(([name]) => name))].sort()).toEqual(['fake-badge', 'fake-cards'])
  expect(found.map(([, file]) => file.replace(/\\/g, '/')).every((f) => f.endsWith('.tscl'))).toBe(true)
})

test("dev: a package's component renders, and the server starts without converting a page", async () => {
  let conversions = 0
  const server = await createServer({
    root, configFile: false, logLevel: 'silent', server: { port: 0 },
    plugins: [clarusjs({ sources: [{ extension: '.note', toTscl: (code) => { conversions++; return `<p>${code.trim()}</p>\n` } }] })],
  })
  await server.listen()
  try {
    expect(conversions).toBe(0)
    const html = await (await fetch(server.resolvedUrls!.local[0]!)).text()
    expect(html).toMatch(/<b[^>]*>new<\/b>/)
    expect(html).toContain('hello')
    expect(html).toContain('from the package')
  } finally {
    await server.close()
  }
}, 30_000)
