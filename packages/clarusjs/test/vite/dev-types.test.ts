// #1594: the dev server writes .clarusjs/routes.d.ts and endpoints.d.ts at start and as src/pages changes, so href()
// and api() are typed without running clarusjs check, and tells the browser (devtools) with a clarusjs:routes event.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

test('dev server: routes.d.ts and endpoints.d.ts written at start and kept current; clarusjs:routes sent on a change', async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devtypes-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/api/a.ts', 'export const GET = () => new Response()\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  // Right after listen() the watcher can miss a file written (its directory watches are still being set up, though it
  // reports ready): write a probe until it's heard.
  let heard = false
  server.watcher.on('all', (_, f) => { heard ||= f.endsWith('_probe.txt') })
  for (let i = 0; i < 50 && !heard; i++) { writeFileSync(resolve(root, 'src/pages/_probe.txt'), String(i)); await new Promise((r) => setTimeout(r, 100)) }
  const sent: unknown[] = []
  const send = server.environments.client.hot.send.bind(server.environments.client.hot)
  server.environments.client.hot.send = ((payload: unknown) => { sent.push(payload); return send(payload as never) }) as typeof send
  const read = (name: string) => (existsSync(resolve(root, '.clarusjs', name)) ? readFileSync(resolve(root, '.clarusjs', name), 'utf8') : '')
  const until = async (ok: () => boolean) => { for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 100)) }
  try {
    expect(read('routes.d.ts')).toContain('"/": {}')
    expect(read('endpoints.d.ts')).toContain('"/api/a": { GET:')
    w('src/pages/api/b/[id].ts', 'export const POST = () => new Response()\n')
    await until(() => read('endpoints.d.ts').includes('/api/b/[id]'))
    expect(read('endpoints.d.ts')).toContain('"/api/b/[id]": { POST:')
    w('src/pages/api/a.ts', 'export const GET = () => new Response()\nexport const DELETE = () => new Response()\n')
    await until(() => read('endpoints.d.ts').includes('DELETE'))
    expect(read('endpoints.d.ts')).toContain('DELETE: typeof import')
    await until(() => sent.some((p) => (p as { event?: string }).event === 'clarusjs:routes'))
    expect(sent).toContainEqual({ type: 'custom', event: 'clarusjs:routes', data: {} })
  } finally {
    await server.close()
  }
}, 30_000)
