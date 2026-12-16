// #1595: the dev server serves the OpenAPI document at /__clarusjs/openapi.json, made fresh on each request (a schema
// edited shows at once), and the plugin's api.endpoints() gives devtools the same manifest.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('dev server: /__clarusjs/openapi.json lists plain and defineHandler() endpoints; api.endpoints() is the manifest', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-openapi-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('package.json', JSON.stringify({ name: 'shop', version: '2.0.0', type: 'module' }))
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/api/plain/[id].ts', 'export const GET = () => new Response()\n')
  const typed = (field: string) => `import { defineHandler } from 'clarusjs/server'\nimport { z } from 'zod'\nexport const POST = defineHandler({ body: z.object({ ${field}: z.string() }) }, () => ({ ok: true }))\n`
  w('src/pages/api/items.ts', typed('name'))
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  symlinkSync(resolve(import.meta.dirname, '../../node_modules/zod'), resolve(root, 'node_modules/zod'), 'junction')
  const plugin = clarusjs()
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [plugin] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  try {
    const res = await fetch(new URL('/__clarusjs/openapi.json', url))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toMatch(/^application\/json/)
    const doc = await res.json()
    expect(doc.info).toEqual({ title: 'shop', version: '2.0.0' })
    expect(doc.paths['/api/plain/{id}'].get.parameters).toEqual([{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }])
    expect(doc.paths['/api/items'].post.requestBody.content['application/json'].schema.properties).toEqual({ name: { type: 'string' } })
    w('src/pages/api/items.ts', typed('title'))
    let after: any
    for (let i = 0; i < 50; i++) {
      after = await (await fetch(new URL('/__clarusjs/openapi.json', url))).json()
      if (after.paths['/api/items'].post.requestBody.content['application/json'].schema.properties.title) break
      await new Promise((r) => setTimeout(r, 100))
    }
    expect(after.paths['/api/items'].post.requestBody.content['application/json'].schema.properties).toEqual({ title: { type: 'string' } })
    const entries = await (plugin.api as { endpoints(): Promise<{ route: string }[]> }).endpoints()
    expect(entries.map((e) => e.route)).toEqual(['/api/items', '/api/plain/[id]'])
  } finally {
    await server.close()
  }
}, 30_000)

test('#1619: the dev server takes api.bodyLimit as its body limit', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devlimit-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/api/echo.ts', 'export async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs({ api: { bodyLimit: 2000 } })] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  try {
    expect(await (await fetch(new URL('/api/echo', url), { method: 'POST', body: 'x'.repeat(1500) })).text()).toBe('1500')
    const big = await fetch(new URL('/api/echo', url), { method: 'POST', body: 'x'.repeat(2001) })
    expect(big.status).toBe(413)
    expect(await big.json()).toEqual({ type: 'about:blank', title: 'Payload too large', status: 413 })
  } finally { await server.close() }
}, 60_000)
