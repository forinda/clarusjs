// #2184: a test next to its page (src/pages/index.test.ts, as Getting started puts it) and a .spec file are tests,
// not routes: the built server answers 404 for them and bundles neither (nor their vitest import).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2184-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = (root: string) => createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] }).then((b) => b.buildApp())
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]))

test('test and spec files in the route folders are not endpoints, and stay out of the server build', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>home</h1>',
    'src/pages/index.test.ts': "import { expect, test } from 'vitest'\ntest('TEST_MARK', () => expect(1).toBe(1))\n",
    'src/pages/api/items.ts': "export const GET = () => Response.json({ ok: true })\n",
    'src/pages/api/items.spec.ts': "export const GET = () => new Response('SPEC_MARK')\n",
    'src/pages/api/items.test.mjs': "export const GET = () => new Response('MJS_MARK')\n",
  })
  await build(root)
  const { default: server } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect((await server.fetch(new Request('https://x.test/api/items'))).status).toBe(200)
  for (const path of ['/index.test', '/api/items.spec', '/api/items.test']) expect((await server.fetch(new Request(`https://x.test${path}`))).status, path).toBe(404)
  expect(walk(resolve(root, 'dist')).filter((f) => /TEST_MARK|SPEC_MARK|MJS_MARK|from ["']vitest["']/.test(readFileSync(f, 'utf8')))).toEqual([])
}, 120_000)
