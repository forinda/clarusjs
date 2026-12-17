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
