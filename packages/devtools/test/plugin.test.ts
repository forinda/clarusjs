// #1650: the devtools plugin under a real dev server: its client is injected and served, and it answers the allowed
// requests over Vite's HMR channel, nothing else.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from 'clarusjs/vite'
import { clarusjsDevtools } from '../src/index.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
let server: ViteDevServer
let url: string

function app(): string {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devtools-'))
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/about.tscl', '<h1>About</h1>\n')
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../../clarusjs'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}

beforeAll(async () => {
  server = await createServer({ root: app(), configFile: false, customLogger: quiet, plugins: [clarusjs(), clarusjsDevtools()], server: { port: 0 } })
  await server.listen()
  const address = server.httpServer!.address()
  url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
})
afterAll(async () => { await server?.close() })

// One request over the HMR socket, as the client sends it.
async function call(method: string, ...args: unknown[]): Promise<{ id: number; result?: unknown; error?: string }> {
  const ws = new WebSocket(`${url.replace('http', 'ws')}/?token=${server.config.webSocketToken}`, 'vite-hmr')
  try {
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
    const reply = new Promise<{ id: number; result?: unknown; error?: string }>((ok) => {
      ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.type === 'custom' && m.event === 'clarusjs:devtools:reply') ok(m.data) }
    })
    ws.send(JSON.stringify({ type: 'custom', event: 'clarusjs:devtools', data: { id: 7, method, args } }))
    return await reply
  } finally { ws.close() }
}

test('each page loads the devtools client, and the client is served', async () => {
  const html = await (await fetch(`${url}/`)).text()
  const src = /<script type="module" src="([^"]*devtools[^"]*)"><\/script>/.exec(html)?.[1]
  expect(src).toBeTruthy()
  const res = await fetch(`${url}${src}`)
  expect(res.status).toBe(200)
  const code = await res.text()
  expect(code).toContain('ui.ts')
  // Its own modules are served too, though the package sits outside the app (as a linked workspace package does)
  const rpc = /from "([^"]*ui\.ts[^"]*)"/.exec(code)?.[1]
  expect(rpc).toBeTruthy()
  const mod = await fetch(`${url}${rpc}`)
  expect(mod.status).toBe(200)
  expect(await mod.text()).toContain('__clarusjsDevtools')
})

test('routes, match and components answer over the HMR channel', async () => {
  expect(await call('routes')).toMatchObject({ id: 7, result: [{ pattern: '/about', kind: 'page' }, { pattern: '/', kind: 'page' }] })
  expect(await call('match', '/about')).toEqual({ id: 7, result: { pattern: '/about', kind: 'page', params: {} } })
  expect((await call('components')).result).toEqual(expect.any(Object))
})

test('rule 2: anything outside the allowed, read-only methods is refused', async () => {
  for (const method of ['client', 'constructor', '__proto__', 'toString', 'nope']) {
    expect(await call(method), method).toEqual({ id: 7, error: `clarusjs devtools: no method ${method}` })
  }
})

test('without clarusjs() in the plugins, it says what is missing', async () => {
  await expect(createServer({ root: app(), configFile: false, customLogger: quiet, plugins: [clarusjsDevtools()], server: { port: 0 } }))
    .rejects.toThrow('clarusjsDevtools() needs clarusjs() in the Vite plugins')
})

test('rule 1: in a build it does nothing: no client, no devtools string in any output', async () => {
  const root = app()
  await (await createBuilder({ root, configFile: false, logLevel: 'silent', plugins: [clarusjs(), clarusjsDevtools()] })).buildApp()
  const dist = resolve(root, 'dist')
  const out = (readdirSync(dist, { recursive: true }) as string[]).filter((f) => /\.(m?js|html)$/.test(f))
  expect(out.length).toBeGreaterThan(0)
  for (const f of out) expect(readFileSync(resolve(dist, f), 'utf8'), f).not.toMatch(/clarusjs-devtools|clarusjs:devtools|__clarusjsDevtools/)
}, 120_000)

test('#1652: shipped answers each island\'s size on a page from the last build\'s manifest, null without one', async () => {
  expect(await call('shipped', '/')).toEqual({ id: 7, result: null })
  const dist = resolve(server.config.root, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(resolve(dist, 'clarusjs-manifest.json'), JSON.stringify({ routes: { '/about': { islands: [{ component: 'counter', gzip: 412 }] } } }))
  expect(await call('shipped', '/about/')).toEqual({ id: 7, result: { counter: 412 } })
  expect(await call('shipped', '/nope')).toEqual({ id: 7, result: null })
})

test('#1653: the panel is served from its built folder at /__clarusjs/devtools/, nothing outside it', async () => {
  const panel = mkdtempSync(resolve(tmpdir(), 'clarus-panel-'))
  mkdirSync(resolve(panel, 'assets'))
  writeFileSync(resolve(panel, 'index.html'), '<!doctype html><title>panel</title>')
  writeFileSync(resolve(panel, 'assets/app.js'), 'export {}')
  writeFileSync(resolve(panel, '../secret.txt'), 'no')
  const s = await createServer({ root: app(), configFile: false, customLogger: quiet, plugins: [clarusjs(), clarusjsDevtools({ panelDir: panel })], server: { port: 0 } })
  await s.listen()
  const at = `http://localhost:${(s.httpServer!.address() as { port: number }).port}`
  try {
    const page = await fetch(`${at}/__clarusjs/devtools/`)
    expect([page.status, page.headers.get('content-type'), await page.text()]).toEqual([200, 'text/html; charset=utf-8', '<!doctype html><title>panel</title>'])
    expect((await fetch(`${at}/__clarusjs/devtools/assets/app.js`)).headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect((await fetch(`${at}/__clarusjs/devtools/%2e%2e/secret.txt`)).status).toBe(404)
    expect((await fetch(`${at}/__clarusjs/devtools/nope.js`)).status).toBe(404)
  } finally {
    await s.close()
  }
})

test('#1653: without a built panel, the panel URL says how to build it', async () => {
  const s = await createServer({ root: app(), configFile: false, customLogger: quiet, plugins: [clarusjs(), clarusjsDevtools({ panelDir: resolve(tmpdir(), 'clarus-no-panel-here') })], server: { port: 0 } })
  await s.listen()
  try {
    const res = await fetch(`http://localhost:${(s.httpServer!.address() as { port: number }).port}/__clarusjs/devtools/`)
    expect(res.status).toBe(503)
    expect(await res.text()).toContain('build:panel')
  } finally {
    await s.close()
  }
})

test('#1653: suggest, why and diagnostics are allowed; nothing else new is', async () => {
  expect(await call('suggest', '/about')).toEqual({ id: 7, result: ['/about'] })
  expect(await call('why', 'src/pages/about.tscl')).toEqual({ id: 7, result: null })
  expect((await call('diagnostics')).result).toEqual(expect.any(Array))
  expect((await call('devtoolsApi')).error).toBe('clarusjs devtools: no method devtoolsApi')
}, 60_000)

test('#1656: traces and endpoints are allowed; record (the handler\'s own) is not', async () => {
  expect((await call('traces')).result).toEqual(expect.any(Array))
  expect((await call('endpoints')).result).toEqual(expect.any(Array))
  expect((await call('record', { path: '/forged' })).error).toBe('clarusjs devtools: no method record')
}, 60_000)

// With the Vite DevTools hub (@vitejs/devtools), the devtools are one entry in its dock: the hub calls each plugin's
// devtools.setup, and the page's client learns from its config module whether that happened.
type Hooks = { resolveId(id: string): string | undefined; load(id: string): string | undefined; devtools: { setup(ctx: unknown): void } }

test('under a Vite base, Pick imports its module from under the base (Vite answers nothing outside it)', () => {
  const plugin = clarusjsDevtools() as unknown as Hooks & { configResolved(c: unknown): void }
  const entries: Record<string, unknown>[] = []
  plugin.configResolved({ root: '/app', base: '/docs/', build: { outDir: 'dist' }, plugins: [{ name: 'clarusjs', api: { devtools: {} } }] })
  plugin.devtools.setup({ docks: { register: (entry: Record<string, unknown>) => void entries.push(entry) } })
  expect(entries[1]).toMatchObject({ action: { importFrom: '/docs/@id/virtual:clarusjs-devtools/pick' } })
})

test('devtools.setup registers the panel as an iframe dock entry, and Pick as a toggle action', () => {
  const plugin = clarusjsDevtools() as unknown as Hooks
  const entries: Record<string, unknown>[] = []
  plugin.devtools.setup({ docks: { register: (entry: Record<string, unknown>) => void entries.push(entry) } })
  expect(entries).toHaveLength(2)
  expect(entries[1]).toMatchObject({ id: 'clarusjs:pick', title: 'Pick a component', type: 'action', toggle: true, category: 'framework', when: 'clientType == embedded', action: { importFrom: '/@id/virtual:clarusjs-devtools/pick' } })
  expect(String(entries[1]!.icon)).toMatch(/^data:image\/svg\+xml,/)
  // The action's module is the plugin's own
  expect(plugin.resolveId('virtual:clarusjs-devtools/pick')).toMatch(/pick\.(ts|js)$/)
  expect(entries[0]).toMatchObject({ id: 'clarusjs', title: 'clarusjs', type: 'iframe', url: '/__clarusjs/devtools/', category: 'framework', when: 'clientType == embedded' })
  expect(String(entries[0]!.icon)).toMatch(/^data:image\/svg\+xml,/)
})

test("the client's config says whether the hub registered it", () => {
  const plugin = clarusjsDevtools() as unknown as Hooks
  const id = plugin.resolveId('virtual:clarusjs-devtools/config')!
  expect(id).toBe('\0virtual:clarusjs-devtools/config')
  expect(plugin.load(id)).toContain('export const hub = false')
  plugin.devtools.setup({ docks: { register() {} } })
  expect(plugin.load(id)).toContain('export const hub = true')
})

test('the dock entry shows the error count from the last diagnostics, in red; none when there are no errors', async () => {
  const plugin = clarusjsDevtools() as unknown as Hooks & { configResolved(c: unknown): void; configureServer(s: unknown): void }
  const updates: Record<string, unknown>[] = []
  plugin.devtools.setup({ docks: { register: (entry: { id: string }) => ({ update: (patch: Record<string, unknown>) => { if (entry.id === 'clarusjs') updates.push(patch) } }) } })
  let found = [{ severity: 'error' }, { severity: 'warning' }, { severity: 'error' }]
  plugin.configResolved({ root: '/app', build: { outDir: 'dist' }, plugins: [{ name: 'clarusjs', api: { devtools: { diagnostics: async () => found } } }] })
  let handler: (data: unknown, client: { send(e: string, d: unknown): void }) => Promise<void> = async () => {}
  plugin.configureServer({ middlewares: { use() {} }, environments: { client: { hot: { on: (_: string, h: typeof handler) => { handler = h } } } } })
  const client = { send() {} }
  await handler({ id: 1, method: 'diagnostics' }, client)
  expect(updates.at(-1)).toEqual({ badge: '2', badgeVariant: 'danger' })
  found = [{ severity: 'warning' }]
  await handler({ id: 2, method: 'diagnostics' }, client)
  expect(updates.at(-1)).toEqual({ badge: undefined, badgeVariant: 'danger' })
})

test("each plugin's devtools panel is an iframe dock entry of its own (category app), after clarusjs's", () => {
  const plugin = clarusjsDevtools() as unknown as Hooks & { configResolved(c: unknown): void }
  const panels = [{ owner: 'clarusjs-db', id: 'db', title: 'Database', icon: 'ph:database', url: '/__db/' }, { owner: 'clarusjs-x', id: 'x', title: 'X', url: '/__x/' }]
  plugin.configResolved({ root: '/app', base: '/', build: { outDir: 'dist' }, plugins: [{ name: 'clarusjs', api: { devtools: { panels: () => panels } } }] })
  const entries: Record<string, unknown>[] = []
  plugin.devtools.setup({ docks: { register: (entry: Record<string, unknown>) => void entries.push(entry) } })
  expect(entries.slice(2)).toEqual([
    { id: 'clarusjs-panel:db', title: 'Database', icon: 'ph:database', type: 'iframe', url: '/__db/', category: 'app', when: 'clientType == embedded' },
    { id: 'clarusjs-panel:x', title: 'X', icon: 'ph:puzzle-piece', type: 'iframe', url: '/__x/', category: 'app', when: 'clientType == embedded' },
  ])
})

test("/__clarusjs/devtools/panel/<id> sends the frame to the page that plugin registered; any other id is a 404", async () => {
  const db = { name: 'clarusjs-db', clarusjs: { setup(ctx: { devtools: { panel(p: object): void } }) { ctx.devtools.panel({ id: 'db', title: 'Database', url: '/__db/' }); ctx.devtools.panel({ id: 'u', title: 'U', url: '/数据库/?q=a%20b#x' }) } } }
  const panel = mkdtempSync(resolve(tmpdir(), 'clarus-panel-'))
  writeFileSync(resolve(panel, 'index.html'), '<!doctype html><title>panel</title>')
  const s = await createServer({ root: app(), configFile: false, customLogger: quiet, plugins: [clarusjs(), clarusjsDevtools({ panelDir: panel }), db], server: { port: 0 } })
  await s.listen()
  const at = `http://localhost:${(s.httpServer!.address() as { port: number }).port}`
  try {
    const found = await fetch(`${at}/__clarusjs/devtools/panel/db`, { redirect: 'manual' })
    expect([found.status, found.headers.get('location')]).toEqual([302, '/__db/'])
    // A non-ASCII path is sent percent-encoded (a raw one is an invalid header); escapes, query and hash kept.
    const unicode = await fetch(`${at}/__clarusjs/devtools/panel/u`, { redirect: 'manual' })
    expect([unicode.status, unicode.headers.get('location')]).toEqual([302, '/%E6%95%B0%E6%8D%AE%E5%BA%93/?q=a%20b#x'])
    for (const id of ['nope', 'db/x', '..%2Fdb']) expect((await fetch(`${at}/__clarusjs/devtools/panel/${id}`, { redirect: 'manual' })).status).toBe(404)
  } finally {
    await s.close()
  }
})

test('#2058 a call whose server side throws a non-Error, or an Error with no message, still replies with an error', async () => {
  const plugin = clarusjsDevtools() as unknown as Hooks & { configResolved(c: unknown): void; configureServer(s: unknown): void }
  let thrown: unknown = 'no routes today'
  plugin.configResolved({ root: '/app', build: { outDir: 'dist' }, plugins: [{ name: 'clarusjs', api: { devtools: { routes: async () => { throw thrown } } } }] })
  let handler: (data: unknown, client: { send(e: string, d: unknown): void }) => Promise<void> = async () => {}
  plugin.configureServer({ middlewares: { use() {} }, environments: { client: { hot: { on: (_: string, h: typeof handler) => { handler = h } } } } })
  const replies: { error?: string }[] = []
  const client = { send: (_: string, d: unknown) => void replies.push(d as { error?: string }) }
  for (const t of ['no routes today', new Error(''), undefined]) {
    thrown = t
    await handler({ id: 1, method: 'routes' }, client)
  }
  expect(replies.map((r) => r.error)).toEqual(['no routes today', 'Error', 'clarusjs devtools: routes failed'])
})

test("#2059 an island's shipped size is found for the path the page sends: under the base, %-escaped", async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-devtools-shipped-'))
  mkdirSync(resolve(root, 'dist'))
  writeFileSync(resolve(root, 'dist/clarusjs-manifest.json'), JSON.stringify({ version: 1, routes: { '/': { islands: [{ component: 'home', gzip: 1 }] }, '/about': { islands: [{ component: 'counter', gzip: 321 }] }, '/café': { islands: [{ component: 'counter', gzip: 123 }] }, '/p/a%20b': { islands: [{ component: 'row', gzip: 7 }] } } }))
  const plugin = clarusjsDevtools() as unknown as Hooks & { configResolved(c: unknown): void; configureServer(s: unknown): void }
  plugin.configResolved({ root, base: '/docs/', build: { outDir: 'dist' }, plugins: [{ name: 'clarusjs', api: { devtools: {} } }] })
  let handler: (data: unknown, client: { send(e: string, d: unknown): void }) => Promise<void> = async () => {}
  plugin.configureServer({ middlewares: { use() {} }, environments: { client: { hot: { on: (_: string, h: typeof handler) => { handler = h } } } } })
  const replies: { result?: unknown }[] = []
  const client = { send: (_: string, d: unknown) => void replies.push(d as { result?: unknown }) }
  for (const path of ['/docs/about', '/docs/about/', new URL('http://x/docs/café').pathname, '/docs/', '/docs', '/docs/p/a%20b']) await handler({ id: 1, method: 'shipped', args: [path] }, client)
  expect(replies.map((r) => r.result)).toEqual([{ counter: 321 }, { counter: 321 }, { counter: 123 }, { home: 1 }, { home: 1 }, { row: 7 }])
})
