// #1133: in dev, a component file added (or removed) reaches the pages already using its tag, without a restart.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'

async function dev(files: Record<string, string>, check: (s: { w: (path: string, text: string) => void; rm: (path: string) => void; get: (path: string) => Promise<{ status: number; html: string }>; until: (path: string, ok: (html: string) => boolean) => Promise<string>; server: ViteDevServer }) => Promise<void>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devcomp-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  for (const [path, text] of Object.entries(files)) w(path, text)
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  // One address (CI #2942): localhost is ::1 and 127.0.0.1, and Node gives each connect attempt 250 ms, timed in this
  // process, which the server's recompile can keep busy past it on a loaded Windows runner (ETIMEDOUT ::1)
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  const get = async (path: string) => {
    const res = await fetch(new URL(path, url))
    return { status: res.status, html: await res.text() }
  }
  // The watcher hears the file a moment later: ask until the page changes, or give up.
  const until = async (path: string, ok: (html: string) => boolean) => {
    for (let i = 0; i < 50; i++) {
      const { status, html } = await get(path)
      if (status === 200 && ok(html)) return html
      await new Promise((r) => setTimeout(r, 100))
    }
    return (await get(path)).html
  }
  try {
    await check({ w, rm: (path) => rmSync(resolve(root, path)), get, until, server })
  } finally {
    await server.close()
  }
}

test('dev server: a component added is rendered by a page already using its tag; removed, it no longer is', async () => {
  await dev({ 'src/pages/index.tscl': '<h1>Home</h1>\n<site-card />\n' }, async ({ w, rm, get, until }) => {
    const first = await get('/')
    expect(first.status).toBe(200)
    expect(first.html).not.toContain('card body')
    w('src/components/site-card.tscl', '<p class="card">card body</p>\n')
    expect(await until('/', (h) => h.includes('card body'))).toMatch(/<p class="card[^"]*">card body<\/p>/)
    rm('src/components/site-card.tscl')
    expect(await until('/', (h) => !h.includes('card body'))).not.toContain('card body')
  })
}, 30_000)

test('dev server: a component added is rendered by a page that @imports it', async () => {
  await dev({ 'src/pages/index.tscl': "@import card from '../components/card.tscl'\n<h1>Home</h1>\n<card />\n" }, async ({ w, get, until }) => {
    expect((await get('/')).html).not.toContain('card body') // an error page: the file doesn't exist yet
    w('src/components/card.tscl', '<p class="card">card body</p>\n')
    expect(await until('/', (h) => h.includes('card body'))).toMatch(/<p class="card[^"]*">card body<\/p>/)
  })
}, 30_000)

test('dev server: a component added sends the browser a full reload', async () => {
  await dev({ 'src/pages/index.tscl': '<h1>Home</h1>\n<site-card />\n' }, async ({ w, get, until, server }) => {
    await get('/')
    const sent: unknown[] = []
    const send = server.environments.client.hot.send.bind(server.environments.client.hot)
    server.environments.client.hot.send = ((payload: unknown) => { sent.push(payload); return send(payload as never) }) as typeof send
    w('src/components/site-card.tscl', '<p class="card">card body</p>\n')
    await until('/', (h) => h.includes('card body'))
    expect(sent).toContainEqual(expect.objectContaining({ type: 'full-reload' }))
  })
}, 30_000)

// #1873: clarusjs check writes .clarusjs/virtual/<file>.tscl?render.ts next to a running dev server. A file path has no
// query: that name isn't a component, and its arrival must not recompile and reload the pages (it closed the devtools).
// Not on Windows, where a file name can't hold a ? (check doesn't write these there).
test.skipIf(process.platform === 'win32')('dev server: a file whose name has .tscl? in it (check\'s ?render declarations) reloads nothing', async () => {
  await dev({ 'src/pages/index.tscl': '<h1>Home</h1>\n' }, async ({ w, get, server }) => {
    await get('/')
    const sent: unknown[] = []
    const send = server.environments.client.hot.send.bind(server.environments.client.hot)
    server.environments.client.hot.send = ((payload: unknown) => { sent.push(payload); return send(payload as never) }) as typeof send
    w('.clarusjs/virtual/src/pages/index.tscl?render.ts', "export { render } from './index.tscl.ts'\n")
    server.watcher.emit('add', resolve(server.config.root, '.clarusjs/virtual/src/pages/index.tscl?render.ts'))
    await new Promise((r) => setTimeout(r, 300))
    expect(sent).toEqual([])
  })
}, 30_000)
