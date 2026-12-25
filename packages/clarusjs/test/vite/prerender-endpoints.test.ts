// #872 P4: `export const prerender = true` on a GET endpoint: the build calls it once and writes its body to
// dist/client at the route's own path (llms.txt, a feed, registry JSON), so a static host serves it. It is no longer
// a server route. Only static routes: one with params, or without a GET, fails the build, naming the file.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import { prerenderedEndpoint } from '../../src/check/endpoint-exports.ts'
import clarusjs from '../../src/vite/plugin.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-prerender-endpoints-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const build = async (root: string) => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()

test('prerenderedEndpoint: `export const prerender = true`, read from the source', () => {
  expect(prerenderedEndpoint('export const prerender = true\nexport const GET = () => new Response()')).toBe(true)
  expect(prerenderedEndpoint('export const prerender = false\nexport const GET = () => new Response()')).toBe(false)
  expect(prerenderedEndpoint('export const GET = () => new Response()')).toBe(false)
  expect(prerenderedEndpoint('export const prerender = ')).toBe(false)
})

test('#872: a prerendered GET endpoint is written to dist/client at its path, and is no server route', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/llms.txt.ts': "export const prerender = true\nexport const GET = () => new Response('# Site\\n- [Home](/)\\n', { headers: { 'content-type': 'text/plain' } })\n",
    'src/pages/api/registry.json.ts': 'export const prerender = true\nexport const GET = () => Response.json({ items: 2 })\n',
    'src/pages/api/live.ts': 'export const GET = () => Response.json({ now: 1 })\n',
  })
  await build(root)
  expect(readFileSync(resolve(root, 'dist/client/llms.txt'), 'utf8')).toBe('# Site\n- [Home](/)\n')
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/api/registry.json'), 'utf8'))).toEqual({ items: 2 })
  expect(existsSync(resolve(root, 'dist/client/api/live'))).toBe(false)
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect(handler.serverRoutes).toContain('/api/live')
  expect(handler.serverRoutes).not.toContain('/llms.txt')
  expect(handler.serverRoutes).not.toContain('/api/registry.json')
}, 120_000)

test('#872: a prerendered endpoint with params fails the build, naming its file', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/feeds/[tag]/rss.xml.ts': 'export const prerender = true\nexport const GET = () => new Response("<rss/>")\n',
  })
  await expect(build(root)).rejects.toThrow(/src\/pages\/feeds\/\[tag\]\/rss\.xml\.ts: a prerendered endpoint can't have params/)
}, 120_000)

test('#872: a prerendered endpoint without GET fails the build', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/hook.ts': 'export const prerender = true\nexport const POST = () => new Response("ok")\n',
  })
  await expect(build(root)).rejects.toThrow(/src\/pages\/api\/hook\.ts: prerender needs a GET/)
}, 120_000)

test('#872 review: a prerendered endpoint under a +guard.ts fails the build (its file would be public, past the guard)', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/admin/+guard.ts': "export const guard = () => new Response('no', { status: 401 })\n",
    'src/pages/admin/users.json.ts': 'export const prerender = true\nexport const GET = () => Response.json(["ada"])\n',
  })
  await expect(build(root)).rejects.toThrow(/src\/pages\/admin\/\+guard\.ts: a guard runs per request/)
  expect(existsSync(resolve(root, 'dist/client/admin/users.json'))).toBe(false)
}, 120_000)
