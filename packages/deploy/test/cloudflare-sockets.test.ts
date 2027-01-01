// #2162: on the Cloudflare adapter, an endpoint's WebSocket upgrade (WebSocketPair) reaches the visitor as it is, and
// waitUntil() hands its work to ctx.waitUntil(). Runs in workerd (Miniflare), as cloudflare.test.ts does.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Miniflare, Response as MfResponse } from 'miniflare'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import cloudflare from '../src/cloudflare.ts'
import { quiet, site } from './helpers.ts'

let mf: Miniflare
beforeAll(async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': [
      'export function GET({ request, cookies }) {',
      "  if (request.headers.get('upgrade') !== 'websocket') return new Response('a WebSocket', { status: 426 })",
      '  const [client, server] = Object.values(new WebSocketPair())',
      '  server.accept()',
      "  server.addEventListener('message', (e) => server.send(`echo: ${e.data}`))",
      "  cookies.set('seen', '1')",
      '  return new Response(null, { status: 101, webSocket: client })',
      '}',
    ].join('\n'),
    'src/pages/api/later.ts': [
      "import { waitUntil } from 'clarusjs/server'",
      'export function POST({ platform }) {',
      "  waitUntil(new Promise((done) => setTimeout(done, 50)).then(() => platform.env.KV.put('later', 'done')))",
      "  return new Response('sent')",
      '}',
    ].join('\n'),
  }, 'clarus-cloudflare-sockets-')
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [cloudflare(), clarusjs({ headers: { '/*': { 'X-Frame-Options': 'DENY' } } })] })).buildApp()
  const modulesRoot = resolve(root, 'dist/client/_worker.js')
  const modules: Record<string, { type: 'esm'; contents: string }> = {}
  for (const file of readdirSync(modulesRoot, { recursive: true, encoding: 'utf8' })) if (/\.m?js$/.test(file)) modules[file.replaceAll('\\', '/')] = { type: 'esm', contents: readFileSync(resolve(modulesRoot, file), 'utf8') }
  mf = new Miniflare({ workers: [{ config: {
    name: 'site', compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'], manifest: { mainModule: 'index.js', modulesRoot, modules },
    env: { KV: { type: 'kv' }, ASSETS: { type: 'fetcher', handler: () => new MfResponse('Not Found', { status: 404 }) } },
  } }] })
}, 120_000)
afterAll(() => mf?.dispose())

test('an endpoint\'s WebSocket upgrade reaches the visitor, its cookie and _headers rules on it', async () => {
  const answer = await mf.dispatchFetch('https://site.example/api/echo', { headers: { upgrade: 'websocket' } })
  expect(answer.status).toBe(101)
  expect(answer.headers.get('set-cookie')).toMatch(/^seen=1;/)
  expect(answer.headers.get('x-frame-options')).toBe('DENY')
  const socket = answer.webSocket!
  socket.accept()
  const heard = new Promise<string>((done) => socket.addEventListener('message', (e) => done(String(e.data))))
  socket.send('hi')
  expect(await heard).toBe('echo: hi')
  socket.close()
})

test('waitUntil() work finishes after the answer, through ctx.waitUntil()', async () => {
  const answer = await mf.dispatchFetch('https://site.example/api/later', { method: 'POST', headers: { origin: 'https://site.example' } })
  expect(await answer.text()).toBe('sent')
  const kv = await mf.getKVNamespace('KV')
  let value: string | null = null
  for (let i = 0; i < 100 && value === null; i++) { value = await kv.get('later', 'text'); if (value === null) await new Promise((next) => setTimeout(next, 20)) }
  expect(value).toBe('done')
})
