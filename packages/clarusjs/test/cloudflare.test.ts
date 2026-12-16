// #604: adapter 'cloudflare' writes a worker (dist/client/_worker.js/, Pages' advanced mode) calling the same fetch
// handler for server routes, _routes.json so static files are served first, and .assetsignore so the folder also works
// as a Worker's static assets. The worker runs under Miniflare (workerd) here, with ASSETS serving dist/client.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { Miniflare } from 'miniflare'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import clarusjs from '../src/vite/plugin.ts'
import { unscoped } from './helpers.ts'

function site(files: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-cloudflare-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

let root: string
let client: string
let mf: Miniflare
beforeAll(async () => {
  root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/about.tscl': '<h1>About</h1>',
    'src/pages/account/[id].tscl': '@input id: string\n@input agent: string\n<h1>Account {{ id }}</h1>\n<p>{{ agent }}</p>',
    'src/pages/account/[id].load.ts': "export function load({ params, request }) { return { id: params.id, agent: request.headers.get('user-agent') } }",
    'src/pages/api/hello.ts': "export function GET({ request }) { return Response.json({ hello: new URL(request.url).searchParams.get('name'), greeting: process.env.GREETING }) }",
    // A helper module under src/pages exports no method: not an endpoint, so not a server route either (#1595).
    'src/pages/api/util.ts': 'export const greet = (name) => `hi ${name}`',
    // #1613: the Worker's env (bindings: vars, R2) reaches an endpoint as platform.env.
    'src/pages/api/bucket/[key].ts': [
      'export async function PUT({ params, request, platform }) { await platform.env.BUCKET.put(params.key, await request.text()); return new Response(null, { status: 204 }) }',
      'export async function GET({ params, platform }) { const o = await platform.env.BUCKET.get(params.key); return Response.json({ text: o && await o.text(), greeting: platform.env.GREETING, waits: typeof platform.ctx.waitUntil }) }',
    ].join('\n'),
  })
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({
    adapter: 'cloudflare', routes: { '/account/*': 'server' }, headers: { '/*': { 'X-Frame-Options': 'DENY' }, '/api/hello': { 'Cache-Control': 'no-store' } },
  })] })).buildApp()
  client = resolve(root, 'dist/client')
  // Static files from dist/client, as Cloudflare serves them (a page at <path>/index.html).
  const assets = (request: Request) => {
    const path = decodeURIComponent(new URL(request.url).pathname)
    for (const file of [path, `${path.replace(/\/?$/, '/')}index.html`]) {
      const at = resolve(client, `.${file}`)
      if (existsSync(at) && statSync(at).isFile()) return new Response(readFileSync(at), { headers: { 'content-type': at.endsWith('.html') ? 'text/html' : 'application/octet-stream' } })
    }
    return new Response('Not Found', { status: 404 })
  }
  mf = new Miniflare({
    modules: true,
    scriptPath: resolve(client, '_worker.js/index.js'),
    modulesRoot: resolve(client, '_worker.js'),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }],
    compatibilityDate: '2025-09-01',
    compatibilityFlags: ['nodejs_compat'],
    bindings: { GREETING: 'from-cloudflare' },
    r2Buckets: ['BUCKET'],
    serviceBindings: { ASSETS: assets },
  })
}, 120_000)
afterAll(() => mf?.dispose())

test('the output: a worker folder, _routes.json naming the server routes, .assetsignore', () => {
  expect(existsSync(resolve(client, '_worker.js/index.js'))).toBe(true)
  expect(JSON.parse(readFileSync(resolve(client, '_routes.json'), 'utf8'))).toEqual({ version: 1, include: ['/account/*', '/api/bucket/*', '/api/hello', '/api/hello/'], exclude: [] })
  expect(readFileSync(resolve(client, '.assetsignore'), 'utf8')).toBe('_worker.js\n_routes.json\n')
})

test('server routes and endpoints run in workerd, with the _headers headers and process.env from the bindings', async () => {
  const page = await mf.dispatchFetch('https://site.example/account/7', { headers: { 'user-agent': 'workerd/1' } })
  expect(page.status).toBe(200)
  const html = unscoped(await page.text())
  expect(html).toContain('<h1>Account 7</h1>')
  expect(html).toContain('<p>workerd/1</p>')
  expect(page.headers.get('x-frame-options')).toBe('DENY')
  expect(page.headers.get('x-content-type-options')).toBe('nosniff')
  expect(await (await mf.dispatchFetch('https://site.example/api/hello?name=ada')).json()).toEqual({ hello: 'ada', greeting: 'from-cloudflare' })
  // The handler answers /api/hello/ as /api/hello: so do its headers.
  for (const path of ['/api/hello', '/api/hello/', '//api/hello', '/api/%68ello']) {
    const res = await mf.dispatchFetch(`https://site.example${path}`)
    if (res.status === 200) expect(res.headers.get('cache-control'), path).toBe('no-store')
  }
  // What decoding would turn into another path: refused (%2e%2e itself, URL parsing already resolves).
  for (const path of ['/api/..%2fhello', '/api%5chello']) expect((await mf.dispatchFetch(`https://site.example${path}`)).status, path).toBe(400)
})

test('anything else is a static file (the worker hands it to ASSETS)', async () => {
  expect(unscoped(await (await mf.dispatchFetch('https://site.example/about')).text())).toContain('<h1>About</h1>')
  expect((await mf.dispatchFetch('https://site.example/nope')).status).toBe(404)
})

test('without server routes: no worker', async () => {
  const plain = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root: plain, configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  expect(existsSync(resolve(plain, 'dist/client/index.html'))).toBe(true)
  expect(existsSync(resolve(plain, 'dist/client/_worker.js'))).toBe(false)
  expect(existsSync(resolve(plain, 'dist/client/_routes.json'))).toBe(false)
}, 120_000)

test('under a base: the worker takes the base and hands static requests to ASSETS without it', async () => {
  const docs = site({ 'src/pages/index.tscl': '<h1>Docs</h1>', 'src/pages/about.tscl': '<h1>About</h1>', 'src/pages/api/ping.ts': 'export function GET() { return new Response("pong") }' })
  await (await createBuilder({ root: docs, base: '/docs/', configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  const out = resolve(docs, 'dist/client')
  expect(JSON.parse(readFileSync(resolve(out, '_routes.json'), 'utf8'))).toEqual({ version: 1, include: ['/docs', '/docs/*'], exclude: [] })
  const asked: string[] = []
  const worker = new Miniflare({
    modules: true, scriptPath: resolve(out, '_worker.js/index.js'), modulesRoot: resolve(out, '_worker.js'),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'],
    serviceBindings: { ASSETS: (request: Request) => { asked.push(new URL(request.url).pathname); return new Response('asset') } },
  })
  try {
    expect(await (await worker.dispatchFetch('https://site.example/docs/api/ping')).text()).toBe('pong')
    const about = await worker.dispatchFetch('https://site.example/docs/about')
    expect(await about.text()).toBe('asset')
    // Cloudflare matches _headers (base-prefixed) against /about here: the worker applies them by the path asked.
    expect(about.headers.get('x-content-type-options')).toBe('nosniff')
    expect(asked).toEqual(['/about'])
  } finally {
    await worker.dispose()
  }
}, 120_000)

test("more include rules than Pages allows (100): the worker takes every request, and hands static ones to ASSETS", async () => {
  const many: Record<string, string> = { 'src/pages/index.tscl': '<h1>Home</h1>' }
  for (let i = 0; i < 51; i++) many[`src/pages/api/e${i}.ts`] = 'export function GET() { return new Response("ok") }'
  const root = site(many)
  await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/_routes.json'), 'utf8'))).toEqual({ version: 1, include: ['/*'], exclude: [] })
}, 120_000)

test('a static site under a base gets the worker too (to serve its files under the base)', async () => {
  const docs = site({ 'src/pages/index.tscl': '<h1>Docs</h1>' })
  await (await createBuilder({ root: docs, base: '/docs/', configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  expect(existsSync(resolve(docs, 'dist/client/_worker.js/index.js'))).toBe(true)
  expect(JSON.parse(readFileSync(resolve(docs, 'dist/client/_routes.json'), 'utf8')).include).toEqual(['/docs', '/docs/*'])
}, 120_000)

test('Workers serve matching assets first: under a base, run_worker_first on the base keeps a page at <base><path> from answering for <path>', async () => {
  // /about's page is about/index.html; a page whose own route is /docs/about is docs/about/index.html. Under the base
  // /docs/, /docs/about/ means the first: asset-first routing would serve the second.
  const docs = site({ 'src/pages/about.tscl': '<h1>About</h1>', 'src/pages/docs/about.tscl': '<h1>Docs about</h1>', 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root: docs, base: '/docs/', configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  const out = resolve(docs, 'dist/client')
  const workers = (routerConfig: object) => new Miniflare({
    modules: true, scriptPath: resolve(out, '_worker.js/index.js'), modulesRoot: resolve(out, '_worker.js'),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: out, binding: 'ASSETS', routerConfig: { has_user_worker: true, ...routerConfig } },
  })
  const assetFirst = workers({})
  const workerFirst = workers({ static_routing: { user_worker: ['/docs', '/docs/*'] } }) // run_worker_first: ["/docs", "/docs/*"]
  try {
    expect(unscoped(await (await assetFirst.dispatchFetch('https://site.example/docs/about/')).text())).toContain('Docs about')
    expect(unscoped(await (await workerFirst.dispatchFetch('https://site.example/docs/about/')).text())).toContain('<h1>About</h1>')
  } finally {
    await assetFirst.dispose()
    await workerFirst.dispose()
  }
}, 120_000)

test('a base longer than Pages allows in a rule (100 characters): the worker takes every request', async () => {
  const base = `/${'a'.repeat(98)}/`
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await (await createBuilder({ root, base, configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  expect(JSON.parse(readFileSync(resolve(root, 'dist/client/_routes.json'), 'utf8')).include).toEqual(['/*'])
}, 120_000)

test('a full-URL (CDN) base moves only the assets: the worker answers at the site root (#653)', async () => {
  const cdn = site({ 'src/pages/index.tscl': '<h1>Docs</h1>', 'src/pages/api/ping.ts': 'export function GET() { return new Response("pong") }' })
  await (await createBuilder({ root: cdn, base: 'https://cdn.example/docs/', configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  expect(JSON.parse(readFileSync(resolve(cdn, 'dist/client/_routes.json'), 'utf8')).include).toEqual(['/api/ping', '/api/ping/']) // at the root, not under /docs
}, 120_000)

test('#917: under a base, a page answers at its canonical URL and a static file redirect stays under the base; a missing one gets 404.html', async () => {
  const docs = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/guide/install.tscl': '<h1>Install</h1>', 'src/pages/404.tscl': '<h1>Not here</h1>', 'public/_redirects': '/legacy /docs/guide/install/ 301\n', 'public/manual/index.html': '<h1>Manual</h1>' })
  await (await createBuilder({ root: docs, base: '/docs/', configFile: false, customLogger: quiet, plugins: [clarusjs({ adapter: 'cloudflare' })] })).buildApp()
  const out = resolve(docs, 'dist/client')
  const mf = new Miniflare({
    modules: true, scriptPath: resolve(out, '_worker.js/index.js'), modulesRoot: resolve(out, '_worker.js'),
    modulesRules: [{ type: 'ESModule', include: ['**/*.js', '**/*.mjs'] }], compatibilityDate: '2025-09-01', compatibilityFlags: ['nodejs_compat'],
    assets: { directory: out, binding: 'ASSETS', routerConfig: { has_user_worker: true, static_routing: { user_worker: ['/docs', '/docs/*'] } } },
  })
  try {
    // #1026: the page's canonical URL (no trailing slash) answers with the page, not a redirect (to the slash form,
    // which also answers: guide/install.html and guide/install/index.html are both there).
    for (const path of ['/docs/guide/install?x=1', '/docs/guide/install/?x=1']) {
      const page = await mf.dispatchFetch(`https://site.example${path}`, { redirect: 'manual' })
      expect(page.status, path).toBe(200)
      expect(unscoped(await page.text())).toContain('<h1>Install</h1>')
    }
    // A folder of public files has only its index.html: the assets' slash redirect keeps the base.
    const r = await mf.dispatchFetch('https://site.example/docs/manual?x=1', { redirect: 'manual' })
    expect(r.status).toBe(307)
    expect(r.headers.get('location')).toBe('/docs/manual/?x=1')
    // A _redirects rule's target is written with the base already: kept as it is (#917 review).
    const moved = await mf.dispatchFetch('https://site.example/docs/legacy', { redirect: 'manual' })
    expect(moved.headers.get('location')).toBe('/docs/guide/install/')
    const missing = await mf.dispatchFetch('https://site.example/docs/nope')
    expect(missing.status).toBe(404)
    expect(unscoped(await missing.text())).toContain('<h1>Not here</h1>')
  } finally {
    await mf.dispose()
  }
}, 120_000)

test('#1613: an endpoint gets the Worker\'s env and ctx as platform: a var and an R2 bucket', async () => {
  const put = await mf.dispatchFetch('http://x.test/api/bucket/note.txt', { method: 'PUT', body: 'hello r2', headers: { origin: 'http://x.test' } })
  expect(put.status).toBe(204)
  const got = await mf.dispatchFetch('http://x.test/api/bucket/note.txt')
  expect(await got.json()).toEqual({ text: 'hello r2', greeting: 'from-cloudflare', waits: 'function' })
})
