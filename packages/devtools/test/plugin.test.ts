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
  expect(code).toContain('__clarusjsDevtools')
  // Its own modules are served too, though the package sits outside the app (as a linked workspace package does)
  const rpc = /from "([^"]*rpc\.ts[^"]*)"/.exec(code)?.[1]
  expect(rpc).toBeTruthy()
  const mod = await fetch(`${url}${rpc}`)
  expect(mod.status).toBe(200)
  expect(await mod.text()).toContain('clarusjs:devtools')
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
