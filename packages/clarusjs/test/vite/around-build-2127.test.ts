// #2127: a folder's +around.ts in a real build: found by the server entry, run around the folder's routes, kept out of
// the browser's files, and a file that exports no around fails the build naming it.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-2127-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = (root: string) => createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/account/*': 'server', '/account': 'server' } })] }).then((b) => b.buildApp())
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(dir, e.name)) : [resolve(dir, e.name)]))

test('the built server runs it around the folder\'s page and endpoint; no browser file holds it', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>home</h1>',
    'src/pages/account/index.tscl': '<h1>account</h1>',
    'src/pages/account/api.ts': "export const GET = () => Response.json({ ok: true })\n",
    'src/pages/account/+around.ts': "import type { AroundContext } from 'clarusjs/server'\nexport async function around(context: AroundContext, next: () => Promise<Response>) {\n  const response = await next()\n  response.headers.set('x-around', 'AROUND_MARK ' + context.url.pathname)\n  return response\n}\n",
  })
  await build(root)
  const { default: server } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  const page = await server.fetch(new Request('https://x.test/account'))
  expect(page.headers.get('x-around')).toBe('AROUND_MARK /account')
  expect(await page.text()).toContain('account</h1>')
  expect((await server.fetch(new Request('https://x.test/account/api'))).headers.get('x-around')).toBe('AROUND_MARK /account/api')
  expect((await server.fetch(new Request('https://x.test/'))).headers.get('x-around')).toBeNull()
  expect(walk(resolve(root, 'dist/client')).filter((f) => readFileSync(f, 'utf8').includes('AROUND_MARK'))).toEqual([])
}, 120_000)

test('a +around.ts that exports no around fails the build, naming it', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>home</h1>',
    'src/pages/account/index.tscl': '<h1>account</h1>',
    'src/pages/account/+around.ts': 'export const Around = () => new Response()\n',
  })
  await expect(build(root)).rejects.toThrow('clarusjs: src/pages/account/+around.ts: exports Around, not around: every request under it would answer 500')
}, 120_000)

test('an around over a page built once fails the build, naming it', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>home</h1>',
    'src/pages/docs/index.tscl': '<h1>docs</h1>',
    'src/pages/docs/+around.ts': 'export const around = (_: unknown, next: () => Promise<Response>) => next()\n',
  })
  await expect(build(root)).rejects.toThrow("src/pages/docs/+around.ts: an around hook runs per request, on 'server' routes and on a 'client' route's data; /docs is built once")
}, 120_000)
