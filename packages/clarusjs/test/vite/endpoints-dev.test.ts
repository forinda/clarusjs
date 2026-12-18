// #872: endpoints in the dev server. (3) A .well-known folder's endpoints are found (Vite's glob skips dot folders
// unless asked). (7) An endpoint's own 404 reaches the client as it answered, not as Vite's.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('#872: a .well-known endpoint answers; an endpoint\'s own 404 keeps its status and body', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-endpoints-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('package.json', JSON.stringify({ name: 'x', type: 'module' }))
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/.well-known/security.txt.ts', "export const GET = () => new Response('Contact: mailto:a@b.c')\n")
  w('src/pages/api/item.ts', "export const GET = () => Response.json({ error: 'no such item' }, { status: 404 })\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  try {
    const known = await fetch(new URL('/.well-known/security.txt', url))
    expect(known.status).toBe(200)
    expect(await known.text()).toBe('Contact: mailto:a@b.c')
    const missing = await fetch(new URL('/api/item', url))
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ error: 'no such item' })
  } finally {
    await server.close()
  }
}, 60_000)

test('#1669 review: a .well-known folder\'s +guard.ts and +config.ts apply to its endpoints', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-endpoints-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('package.json', JSON.stringify({ name: 'x', type: 'module' }))
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/.well-known/private/+guard.ts', "export const guard = () => new Response('no', { status: 401 })\n")
  w('src/pages/.well-known/private/data.ts', "export const GET = () => new Response('secret')\n")
  w('src/pages/.well-known/big/+config.ts', 'export const config = { bodyLimit: 3_000_000 }\n')
  w('src/pages/.well-known/big/upload.ts', 'export const POST = async ({ request }) => new Response(String((await request.arrayBuffer()).byteLength))\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  try {
    const guarded = await fetch(new URL('/.well-known/private/data', url))
    expect(guarded.status).toBe(401)
    expect(await guarded.text()).toBe('no')
    const origin = new URL(url).origin
    const big = await fetch(new URL('/.well-known/big/upload', url), { method: 'POST', headers: { origin }, body: new Uint8Array(2_000_000) })
    expect(big.status).toBe(200)
    expect(await big.text()).toBe('2000000')
  } finally {
    await server.close()
  }
}, 60_000)

test('#896·10: the plugin\'s csrf.trustedOrigins reaches the server; an endpoint\'s export const csrf = false is honoured', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-endpoints-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('package.json', JSON.stringify({ name: 'x', type: 'module' }))
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/api/item.ts', "export const POST = () => new Response('saved')\n")
  w('src/pages/api/hook.ts', "export const csrf = false\nexport const POST = () => new Response('hooked')\n")
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs({ csrf: { trustedOrigins: ['https://app.example.com'] } })] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  const post = (path: string, origin: string) => fetch(new URL(path, url), { method: 'POST', headers: { origin, cookie: 'a=1' } })
  try {
    expect((await post('/api/item', 'https://app.example.com')).status).toBe(200)
    expect((await post('/api/item', 'https://evil.test')).status).toBe(403)
    expect((await post('/api/hook', 'https://evil.test')).status).toBe(200)
  } finally {
    await server.close()
  }
}, 60_000)
