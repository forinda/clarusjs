// #889 P2: in dev, the server entry is generated again on an edit only when what it's made from changes: a page's
// components (imports, tags), its stylesheets, which components have a <style>, its loaders. A text edit only
// re-renders. Added and removed files, and +config.ts edits, still rebuild it.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { expect, test, vi } from 'vitest'
import { serverEntry } from '../../src/vite/server-entry.ts'

vi.mock('../../src/vite/server-entry.ts', async (original) => {
  const m = await original<typeof import('../../src/vite/server-entry.ts')>()
  return { ...m, serverEntry: vi.fn(m.serverEntry) }
})
import clarusjs from '../../src/vite/plugin.ts'

const builds = () => vi.mocked(serverEntry).mock.calls.length

async function site() {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-dev-entry-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home one</h1>\n')
  w('src/pages/about.tscl', '<site-card />\n<p>About</p>\n')
  w('src/components/site-card.tscl', '<div>Card one</div>\n')
  w('src/components/site-note.tscl', '<i>Note</i>\n')
  w('src/pages/api/ping.ts', "export const GET = () => new Response('pong')\n")
  w('src/pages/api/+config.ts', 'export const config = { bodyLimit: 1000 }\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  const server = await createServer({ root, configFile: false, logLevel: 'silent', server: { port: 0 }, plugins: [clarusjs()] })
  await server.listen()
  const url = server.resolvedUrls!.local[0]!
  const get = async (path: string) => { const res = await fetch(new URL(path, url)); return { status: res.status, html: await res.text() } }
  // The watcher hears the file a moment later: ask until the page shows it, or give up.
  const until = async (path: string, ok: (r: { status: number; html: string }) => boolean) => {
    for (let i = 0; i < 50; i++) {
      const r = await get(path)
      if (ok(r)) return r
      await new Promise((done) => setTimeout(done, 100))
    }
    return get(path)
  }
  return { root, w, server, get, until }
}

test('dev: a text edit to a page or a component re-renders without generating the server entry again', async () => {
  const { w, server, get, until } = await site()
  try {
    expect((await get('/')).html).toContain('Home one')
    expect((await get('/about')).html).toContain('Card one')
    const before = builds()
    w('src/pages/index.tscl', '<h1>Home two</h1>\n')
    expect((await until('/', (r) => r.html.includes('Home two'))).html).toContain('Home two')
    w('src/components/site-card.tscl', '<div>Card two</div>\n')
    expect((await until('/about', (r) => r.html.includes('Card two'))).html).toContain('Card two')
    expect(builds()).toBe(before)
  } finally {
    await server.close()
  }
}, 30_000)

test('dev: an edit that changes what the entry reads (a tag, a <style>), an endpoint, a +config.ts, an add or unlink rebuilds it', async () => {
  const { root, w, server, get, until } = await site()
  // Each step: the change, then a request that must show it, and at least one more entry generated.
  const rebuilds = async (change: () => void, path: string, ok: (r: { status: number; html: string }) => boolean) => {
    const before = builds()
    change()
    const r = await until(path, (x) => ok(x) && builds() > before)
    expect(ok(r), r.html.slice(0, 300)).toBe(true)
    expect(builds()).toBeGreaterThan(before)
  }
  try {
    expect((await get('/about')).html).toContain('Card one')
    // a tag: the page now uses another component
    await rebuilds(() => w('src/pages/index.tscl', '<h1>Home</h1>\n<site-note />\n'), '/', (r) => r.html.includes('<i'))
    // a first <style>: the pages using it link its stylesheet
    await rebuilds(() => w('src/components/site-card.tscl', '<div>Card</div>\n<style>div { color: red }</style>\n'), '/about', (r) => r.html.includes('site-card.tscl.css'))
    // an endpoint's source and a folder's +config.ts aren't components: always
    await rebuilds(() => w('src/pages/api/ping.ts', "export const GET = () => new Response('pong two')\n"), '/api/ping', (r) => r.html === 'pong two')
    await rebuilds(() => w('src/pages/api/+config.ts', 'export const config = { bodyLimit: 2000 }\n'), '/api/ping', () => true)
    // a page added, then removed
    await rebuilds(() => w('src/pages/new.tscl', '<h1>New</h1>\n'), '/new', (r) => r.status === 200 && r.html.includes('New'))
    await rebuilds(() => rmSync(resolve(root, 'src/pages/new.tscl')), '/new', (r) => r.status === 404)
  } finally {
    await server.close()
  }
}, 30_000)
