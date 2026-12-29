// #1650: what the dev server tells devtools, through the clarusjs plugin's api.devtools. Dev only, read-only, and every
// path it answers with is from the project root (docs/architecture.md, Devtools, rule 2).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../../src/vite/plugin.ts'
import type { DevtoolsApi } from '../../src/vite/devtools.ts'

const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
let server: ViteDevServer
let url: string
let api: DevtoolsApi

beforeAll(async () => {
  const root = resolve(mkdtempSync(resolve(tmpdir(), 'clarus-devtools-api-')), 'app') // ../outside sits beside it
  const w = (path: string, text: string) => { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  w('src/components/counter.tscl', '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/index.tscl', '<h1>Home</h1>\n')
  w('src/pages/admin/+layout.tscl', '<main><slot /></main>\n')
  w('src/pages/admin/+layout.load.ts', 'export const load = () => ({})\n')
  w('src/pages/admin/+guard.ts', 'export function guard() {}\n')
  w('src/pages/admin/[id].tscl', "@import counter from '../../components/counter.tscl'\n<counter />\n")
  w('src/pages/admin/[id].load.ts', "export const load = () => ({})\nexport const entries = () => [{ id: '1' }, { id: 'a b' }]\n")
  w('src/pages/api/items/[id].ts', 'export const GET = () => new Response()\nexport const DELETE = () => new Response()\n')
  w('src/pages/api/_impl.ts', 'export const GET = () => new Response()\n')
  w('src/pages/api/re.ts', "export * from './_impl.ts'\n")
  w('../outside/far.tscl', '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/far.tscl', "@import far from '../../../outside/far.tscl'\n<far />\n")
  w('../outside2/linked.tscl', '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  mkdirSync(resolve(root, 'src/components'), { recursive: true })
  symlinkSync(resolve(root, '../outside2'), resolve(root, 'src/components/linked'), 'junction') // in the root by name only
  w('src/pages/via-link.tscl', "@import linked from '../components/linked/linked.tscl'\n<linked />\n")
  w('src/pages/admin/100%.ts', 'export const GET = () => new Response()\n')
  w('..cache/widget.tscl', '<script>\n  let n = state(0)\n</script>\n<button (click)="n++">{{ n }}</button>\n')
  w('src/pages/dots.tscl', "@import widget from '../../..cache/widget.tscl'\n<widget />\n")
  w('src/pages/api/util.ts', 'export const twice = (n: number) => n * 2\n')
  mkdirSync(resolve(root, 'node_modules'), { recursive: true })
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  server = await createServer({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/admin/*': 'server' } })], server: { port: 0 } })
  await server.listen()
  const address = server.httpServer!.address()
  url = `http://localhost:${typeof address === 'object' && address ? address.port : 0}`
  api = (server.config.plugins.find((p) => p.name === 'clarusjs')!.api as { devtools: DevtoolsApi }).devtools
})
afterAll(async () => { await server?.close() })

test('routes(): each page and endpoint, with where its parts are; helpers are not routes', () => {
  const routes = api.routes()
  // In the server's order: literal segments before params.
  expect(routes.map((r) => [r.pattern, r.kind])).toEqual([['/admin/100%', 'endpoint'], ['/api/re', 'endpoint'], ['/dots', 'page'], ['/far', 'page'], ['/', 'page'], ['/via-link', 'page'], ['/api/items/[id]', 'endpoint'], ['/admin/[id]', 'page']])
  const at = (pattern: string) => routes.find((r) => r.pattern === pattern)!
  expect(at('/admin/[id]')).toEqual({
    pattern: '/admin/[id]', kind: 'page', file: 'src/pages/admin/[id].tscl', mode: 'server', params: ['id'],
    layouts: ['src/pages/admin/+layout.tscl'], guards: ['src/pages/admin/+guard.ts'],
    loaders: { page: 'src/pages/admin/[id].load.ts', layouts: ['src/pages/admin/+layout.load.ts'] },
    mayShip: ['src/components/counter.tscl'],
  })
  expect(at('/api/items/[id]')).toMatchObject({ file: 'src/pages/api/items/[id].ts', mode: 'server', methods: ['GET', 'DELETE'], guards: [], mayShip: [] })
  expect(at('/')).toMatchObject({ mode: 'static', loaders: { layouts: [] }, mayShip: [] })
})

test('match(): a URL to its route and params; none for an unknown one', () => {
  expect(api.match('/admin/7')).toEqual({ pattern: '/admin/[id]', kind: 'page', params: { id: '7' } })
  expect(api.match('/api/items/a%20b')).toEqual({ pattern: '/api/items/[id]', kind: 'endpoint', params: { id: 'a b' } })
  expect(api.match('/nope/at/all')).toBeNull()
})

test('components(): each component scope id to its file', () => {
  const map = api.components()
  expect(Object.entries(map).find(([, file]) => file === 'src/components/counter.tscl')?.[0]).toMatch(/^counter-/)
})

test('rule 2: every path in the answers is from the project root, never outside it', () => {
  const paths = [...api.routes().flatMap((r) => [r.file, ...r.layouts, ...r.guards, ...(r.loaders.page ? [r.loaders.page] : []), ...r.loaders.layouts, ...r.mayShip]), ...Object.values(api.components())]
  for (const p of paths) expect(p, p).toMatch(/^(?!\/|[A-Za-z]:|\.\.(\/|$))/) // ..cache/ is a folder name, not a step up
})

test('the dev server injects the devtools client only once a devtools plugin has set one', async () => {
  expect(await (await fetch(`${url}/`)).text()).not.toContain('devtools-client')
  api.client = '@id/devtools-client'
  expect(await (await fetch(`${url}/`)).text()).toContain('<script type="module" src="/@id/devtools-client"></script>')
  api.client = undefined
})

test('match(): pages before endpoints, as the server answers: a catch-all page takes an endpoint\'s URL', async () => {
  const at = server.config.root
  writeFileSync(resolve(at, 'src/pages/[...rest].tscl'), '<p>any</p>\n')
  try {
    server.watcher.emit('add', resolve(at, 'src/pages/[...rest].tscl'))
    expect(api.match('/api/items/1')).toEqual({ pattern: '/[...rest]', kind: 'page', params: { rest: 'api/items/1' } })
  } finally {
    rmSync(resolve(at, 'src/pages/[...rest].tscl'))
    server.watcher.emit('unlink', resolve(at, 'src/pages/[...rest].tscl'))
  }
})

test('#1657 review: match() follows the server: trailing slashes dropped, malformed escapes no match', () => {
  expect(api.match('/admin/7/')).toEqual({ pattern: '/admin/[id]', kind: 'page', params: { id: '7' } })
  expect(api.match('/admin/%E0%A4%A')).toBeNull()
})

test('#1657 review: an endpoint whose methods come from export * is a route, its methods unknown', () => {
  const re = api.routes().find((r) => r.pattern === '/api/re')!
  expect(re).toMatchObject({ kind: 'endpoint', file: 'src/pages/api/re.ts' })
  expect(re.methods).toBeUndefined()
  expect(api.match('/api/re')).toMatchObject({ pattern: '/api/re', kind: 'endpoint' })
})

test('#1657 review: a component outside the project root is left out of every answer', () => {
  const far = api.routes().find((r) => r.pattern === '/far')!
  expect(far.mayShip).toEqual([])
  expect(Object.values(api.components()).some((f) => f.includes('outside'))).toBe(false)
})

test('#1657 review: a component reached through a symlink to outside the root is left out too', () => {
  expect(api.routes().find((r) => r.pattern === '/via-link')!.mayShip).toEqual([])
  expect(Object.values(api.components()).some((f) => f.includes('linked'))).toBe(false)
})

test('#1657 review: a page param that fails to decode falls through to the endpoints, as the server does', () => {
  expect(api.match('/admin/100%')).toEqual({ pattern: '/admin/100%', kind: 'endpoint', params: {} })
})

test('#1657 review: a folder whose name starts with .. is still inside the root', () => {
  expect(api.routes().find((r) => r.pattern === '/dots')!.mayShip).toEqual(['..cache/widget.tscl'])
})

test('#1657 review: an all-slash path is no route, as the server has it', () => {
  expect(api.match('//')).toBeNull()
})

test('#1653: suggest() gives concrete paths: the pattern itself, or one per entries()', async () => {
  expect(await api.suggest('/')).toEqual(['/'])
  expect(await api.suggest('/admin/[id]')).toEqual(['/admin/1', '/admin/a%20b'])
  expect(await api.suggest('/api/items/[id]')).toEqual([])
  expect(await api.suggest('/not-a-route')).toEqual([])
})

test('#1654: why() says why a component is an island, at file:line:col; null for a static one', () => {
  expect(api.why('src/components/counter.tscl')).toEqual({ because: 'script', detail: 'code in its <script>', at: 'src/components/counter.tscl:2:3' })
  expect(api.why('src/pages/index.tscl')).toBeNull()
  expect(api.why('../outside/far.tscl')).toBeNull() // rule 2
})

test('#1653: diagnostics() are clarusjs check\'s, with root paths', async () => {
  const found = await api.diagnostics()
  // The lint rules run without TypeScript (this app has none installed, so no type pass, as for the CLI)
  expect(found).toContainEqual(expect.objectContaining({ file: 'src/pages/far.tscl', line: 1, column: 1, severity: 'warning', code: 'multi-word-name' }))
  for (const d of found) expect(d.file, d.file).toMatch(/^(?!\/|[A-Za-z]:|\.\.(\/|$))/)
}, 120_000)

test('#1655: under vite dev, a response names who answered and each step\'s time; traces() has it', async () => {
  const r = await fetch(`${url}/admin/1`)
  expect(r.status).toBe(200)
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('render src/pages/admin/[id].tscl')
  expect(r.headers.get('server-timing')!.split(', ').map((t) => t.split(';')[0])).toEqual(['guard', 'load', 'render'])
  const last = api.traces().at(-1)!
  expect(last).toMatchObject({ method: 'GET', path: '/admin/1', status: 200, answeredBy: { step: 'render', file: 'src/pages/admin/[id].tscl' } })
  expect(last.steps.map((s) => s.file)).toEqual(['src/pages/admin/+guard.ts', 'src/pages/admin/[id].load.ts', 'src/pages/admin/[id].tscl'])
})

test('#1655: traces() keeps the last 200 requests', async () => {
  for (let i = 0; i < 205; i++) await (await fetch(`${url}/?n${i}=1`)).arrayBuffer()
  const all = api.traces()
  expect(all).toHaveLength(200)
  expect(all.at(-1)!.path).toBe('/?n204=…') // with its query's names, not its values (#1996)
})

test('#1655: each trace goes to the browser as clarusjs:trace once a devtools plugin is in, not before', async () => {
  const hot = server.environments.client.hot
  const sent: unknown[] = []
  const send = hot.send
  hot.send = ((payload: unknown) => { sent.push(payload) }) as typeof hot.send
  try {
    await (await fetch(`${url}/`)).arrayBuffer()
    expect(sent.filter((p) => (p as { event?: string }).event === 'clarusjs:trace')).toHaveLength(0)
    api.client = '@id/devtools-client'
    await (await fetch(`${url}/admin/1`)).arrayBuffer()
    expect(sent).toContainEqual({ type: 'custom', event: 'clarusjs:trace', data: expect.objectContaining({ path: '/admin/1', status: 200 }) })
  } finally {
    hot.send = send
    api.client = undefined
  }
})

test('#1656: endpoints() gives each endpoint\'s methods, params and schemas, for the runner', async () => {
  expect(await api.endpoints()).toContainEqual(expect.objectContaining({ route: '/api/items/[id]', file: 'src/pages/api/items/[id].ts', methods: [expect.objectContaining({ method: 'GET', params: ['id'] }), expect.objectContaining({ method: 'DELETE' })] }))
})
