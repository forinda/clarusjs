// #1596: the openapi option writes the OpenAPI document of the app's endpoints into the build (dist/client), made from
// the built server: defineHandler() modules are loaded there for their schemas. Off by default.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { ClarusOptions } from '../../src/vite/options.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
const typed = "import { defineHandler } from 'clarusjs/server'\nimport { z } from 'zod'\nexport const POST = defineHandler({ body: z.object({ name: z.string() }) }, () => ({ ok: true }))\n"

async function build(options: ClarusOptions, extra: Record<string, string> = {}, again?: string) {
  if (again) {
    await (await createBuilder({ root: again, configFile: false, customLogger: quiet, build: { emptyOutDir: false }, plugins: [clarusjs(options)] })).buildApp()
    return again
  }
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-openapi-build-'))
  const files = { 'package.json': JSON.stringify({ name: 'shop', version: '3.1.0', type: 'module' }), 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/api/items.ts': typed, 'src/pages/api/plain.ts': 'export const GET = () => new Response()\n', ...extra }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../node_modules/zod'), resolve(root, 'node_modules/zod'), 'junction')
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs(options)] })).buildApp()
  return root
}

test('off by default: no document', async () => {
  const root = await build({})
  expect(existsSync(resolve(root, 'dist/client/openapi.json'))).toBe(false)
}, 60_000)

test('api.openapi: true writes dist/client/openapi.json, titled from package.json, with the schemas', async () => {
  const root = await build({ api: { openapi: true } })
  const doc = JSON.parse(readFileSync(resolve(root, 'dist/client/openapi.json'), 'utf8'))
  expect(doc.info).toEqual({ title: 'shop', version: '3.1.0' })
  expect(doc.paths['/api/items'].post.requestBody.content['application/json'].schema.properties).toEqual({ name: { type: 'string' } })
  expect(doc.paths['/api/plain'].get.operationId).toBe('getApiPlain')
}, 60_000)

test('api.openapi: { path, info } writes there, with that title', async () => {
  const root = await build({ api: { openapi: { path: '/api/spec.json', info: { title: 'Shop API' } } } })
  const doc = JSON.parse(readFileSync(resolve(root, 'dist/client/api/spec.json'), 'utf8'))
  expect(doc.info).toEqual({ title: 'Shop API', version: '3.1.0' })
}, 60_000)

test('a defineHandler() module that throws when loaded fails the build, naming its file', async () => {
  const broken = "import { defineHandler } from 'clarusjs/server'\nthrow new Error('no database url')\nexport const GET = defineHandler({}, () => null)\n"
  await expect(build({ api: { openapi: true } }, { 'src/pages/api/broken.ts': broken })).rejects.toThrow(/src\/pages\/api\/broken\.ts.*no database url/s)
}, 60_000)

test('#1597 review: a defineHandler() module that keeps a timer running at import doesn\'t hold the build', async () => {
  const ticking = "import { defineHandler } from 'clarusjs/server'\nsetInterval(() => {}, 1000)\nexport const GET = defineHandler({}, () => null)\n"
  const root = await build({ api: { openapi: true } }, { 'src/pages/api/ticking.ts': ticking })
  expect(existsSync(resolve(root, 'dist/client/openapi.json'))).toBe(true)
}, 30_000)

test('#1597 review: a path that would replace a built page fails the build', async () => {
  await expect(build({ api: { openapi: { path: '/index.html' } } })).rejects.toThrow(/openapi: \/index\.html would replace/)
}, 60_000)

test('#1597 review: a build that keeps its output folder refreshes its own openapi.json', async () => {
  const root = await build({ api: { openapi: true } })
  await build({ api: { openapi: true } }, {}, root)
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/openapi.json'), 'utf8')).openapi).toBe('3.1.0')
}, 90_000)

test('#1597 review: a public file at the path is refused, even one with an openapi key', async () => {
  await expect(build({ api: { openapi: true } }, { 'public/openapi.json': '{"openapi":"3.0.0","info":{"title":"mine"}}' })).rejects.toThrow(/openapi: \/openapi\.json would replace a file of the build/)
}, 60_000)

test('#1597 review: a path the build writes, replaces or removes later fails the build, not the document', async () => {
  await expect(build({ api: { openapi: { path: '/sitemap.xml' } }, site: { url: 'https://shop.test' } })).rejects.toThrow(/openapi: \/sitemap\.xml is also written by the build/)
  await expect(build({ api: { openapi: { path: '/.vite/spec.json' } } })).rejects.toThrow(/openapi: \/\.vite\/spec\.json is also written by the build/)
}, 90_000)

test('#1597 review: a page may link to the document: the link check finds it', async () => {
  const root = await build({ api: { openapi: true } }, { 'src/pages/docs.tscl': '<a href="/openapi.json">Spec</a>' })
  expect(existsSync(resolve(root, 'dist/client/openapi.json'))).toBe(true)
}, 60_000)

test('#1597 review: the build lists an export * endpoint with its methods', async () => {
  const root = await build({ api: { openapi: true } }, { 'src/pages/api/star.ts': "export * from '../../handlers/star.ts'\n", 'src/handlers/star.ts': 'export const GET = () => new Response()\nexport const helper = 1\n' })
  expect(Object.keys(JSON.parse(readFileSync(resolve(root, 'dist/client/openapi.json'), 'utf8')).paths['/api/star'])).toEqual(['get'])
}, 60_000)
