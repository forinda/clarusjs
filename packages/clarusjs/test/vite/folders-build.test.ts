// #1620: pages from folders other than src/pages, mounted at prefixes, and folders of endpoints only (api.dirs).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const typed = "import { defineHandler } from 'clarusjs/server'\nimport { z } from 'zod'\nexport const POST = defineHandler({ body: z.object({ name: z.string() }) }, ({ body }) => ({ hi: body.name }))\n"
const options: ClarusOptions = {
  routes: { '/promo/live': 'server' },
  pages: [{ dir: 'site' }, { dir: 'src/marketing', prefix: '/promo' }],
  api: { openapi: true, dirs: [{ dir: 'src/api', prefix: '/api' }, { dir: 'src/uploads', prefix: '/api/uploads', bodyLimit: 50_000_000 }] },
}

function app(extra: Record<string, string> = {}): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-folders-'))
  const files = {
    'package.json': JSON.stringify({ name: 'shop', version: '1.0.0', type: 'module' }),
    'site/index.tscl': '<h1>Home</h1>',
    'site/about.tscl': '<h1>About</h1>',
    'site/legacy.ts': "export const GET = () => Response.json({ legacy: true })\n",
    'src/marketing/sale.tscl': '<h1>Sale</h1>',
    'src/marketing/live.tscl': '@input n: number\n<h1>{{ n }}</h1>',
    'src/marketing/live.load.ts': 'export const load = () => ({ n: 7 })\n',
    'src/api/items.ts': typed,
    'src/api/+guard.ts': "export const guard = ({ request }: { request: Request }) => (request.headers.get('x-key') === 'ok' ? undefined : new Response('no', { status: 401 }))\n",
    'src/api/bulk/+config.ts': "import type { EndpointConfig } from 'clarusjs/server'\nexport const config: EndpointConfig = { bodyLimit: 3000 }\n",
    'src/api/bulk/in.ts': 'export const POST = () => new Response()\n',
    'src/uploads/big.ts': 'export const POST = async ({ request }: { request: Request }) => new Response(String((await request.arrayBuffer()).byteLength))\n',
    ...extra,
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../node_modules/zod'), resolve(root, 'node_modules/zod'), 'junction')
  return root
}
const build = async (root: string) => (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(options)] })).buildApp()

test('pages come from each folder, at its prefix; endpoints from API folders, guarded and limited by folder', async () => {
  const root = app()
  await build(root)
  expect(readFileSync(resolve(root, 'dist/client/index.html'), 'utf8')).toContain('>Home</h1>')
  expect(existsSync(resolve(root, 'dist/client/about/index.html'))).toBe(true)
  expect(readFileSync(resolve(root, 'dist/client/promo/sale/index.html'), 'utf8')).toContain('>Sale</h1>')
  const { default: handler } = await import(`${pathToFileURL(resolve(root, 'dist/server/index.mjs')).href}?t=${Date.now()}`)
  expect(await (await handler.fetch(new Request('http://x/promo/live'))).text()).toContain('>7</h1>')
  // An endpoint under a page folder still works (no breaking change).
  expect(await (await handler.fetch(new Request('http://x/legacy'))).json()).toEqual({ legacy: true })
  const post = (headers: Record<string, string>) => handler.fetch(new Request('http://x/api/items', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ name: 'Ada' }) }))
  expect((await post({})).status).toBe(401)
  const ok = await post({ 'x-key': 'ok' })
  expect(ok.status).toBe(200)
  expect(await ok.json()).toEqual({ hi: 'Ada' })
  expect(await handler.routeBodyLimit('http://x/api/uploads/big', 'POST')).toBe(50_000_000)
  expect(await handler.routeBodyLimit('http://x/api/items', 'POST')).toBeUndefined()
  // A folder's +config.ts (#1621), loaded with the server.
  expect(await handler.routeBodyLimit('http://x/api/bulk/in', 'POST')).toBe(3000)
  const doc = JSON.parse(readFileSync(resolve(root, 'dist/client/openapi.json'), 'utf8'))
  expect(Object.keys(doc.paths).sort()).toEqual(['/api/bulk/in', '/api/items', '/api/uploads/big', '/legacy'])
}, 90_000)

test('a route that is an endpoint in two folders fails the build, naming both files', async () => {
  const root = app({ 'site/api/items.ts': 'export const GET = () => new Response()\n' })
  await expect(build(root)).rejects.toThrow(/site\/api\/items\.ts.*src\/api\/items\.ts|src\/api\/items\.ts.*site\/api\/items\.ts/)
}, 90_000)

test('a stateful page in another page folder gets its island; a component in an API folder keeps its loader', async () => {
  const root = app({
    'site/counter.tscl': '<script lang="ts">\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n<style>button { color: rebeccapurple }</style>\n',
    'site/card.tscl': "@import apiCard from '../src/api/card.tscl'\n<main><apiCard /></main>\n",
    'src/api/card.tscl': '@input n: number\n<p>card {{ n }}</p>\n',
    'src/api/card.load.ts': 'export const load = () => ({ n: 5 })\n',
  })
  await build(root)
  expect(readFileSync(resolve(root, 'dist/client/counter/index.html'), 'utf8')).toContain('<cl-island')
  const css = readdirSync(resolve(root, 'dist/client/assets')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(resolve(root, 'dist/client/assets', f), 'utf8')).join('')
  expect(css).toMatch(/color:(#639|rebeccapurple)/)
  expect(readFileSync(resolve(root, 'dist/client/card/index.html'), 'utf8')).toContain('card 5')
}, 90_000)
