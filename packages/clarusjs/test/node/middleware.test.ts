// #1625: createMiddleware() from clarusjs/node, a (req, res, next) middleware: it answers the built site's files and
// server routes, and leaves anything else to the host's own routes after it. Mounted under a path, that path must
// be the build's base. The mount below copies Express's: req.url loses the mount path, req.originalUrl keeps it.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createMiddleware } from '../../src/node/serve.ts'
import clarusjs from '../../src/vite/plugin.ts'

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => unknown
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

async function built(base = '/', more: Record<string, string> = {}, routes: Record<string, 'server'> = {}, extra: Record<string, unknown> = {}) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mw-'))
  const files: Record<string, string> = {
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': 'export async function POST({ request }) { return Response.json({ got: await request.json() }) }',
    'src/pages/404.tscl': '<h1>Nothing here</h1>',
    ...more,
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, base, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes, ...extra })] })).buildApp()
  return root
}

// A host app: an optional JSON body parser, the middleware (mounted at a path, Express-style), then the host's routes
async function host(mw: Middleware, { at = '', parse = false } = {}) {
  const errors: string[] = []
  const server = createServer(async (req, res) => {
    const rest = () => { res.setHeader('x-host', '1'); res.end(`host ${(req as { originalUrl?: string }).originalUrl ?? req.url}`) }
    if (parse && /^(application\/json|multipart)/.test(req.headers['content-type'] ?? '')) {
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      // a multipart parser (multer, say) leaves fields and files that can't be sent on as they came
      ;(req as { body?: unknown }).body = req.headers['content-type'] === 'application/json' ? JSON.parse(Buffer.concat(chunks).toString()) : { file: {} }
    }
    if (at && !(req.url === at || req.url!.startsWith(at + '/'))) return rest()
    if (at) Object.assign(req, { originalUrl: req.url, url: req.url!.slice(at.length) || '/' })
    await mw(req, res, (err) => {
      if (err) { errors.push(String((err as Error).message)); res.statusCode = 500; return void res.end() }
      if (at) req.url = (req as { originalUrl?: string }).originalUrl
      rest()
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return { errors, origin, close: () => new Promise<void>((done) => server.close(() => done())) }
}

describe('#1625: createMiddleware()', () => {
  let root: string
  let docsRoot: string
  beforeAll(async () => { [root, docsRoot] = await Promise.all([built(), built('/docs/')]) }, 120_000)
  const closing: (() => Promise<void>)[] = []
  afterAll(() => Promise.all(closing.map((c) => c())))
  const start = async (...args: Parameters<typeof host>) => { const h = await host(...args); closing.push(h.close); return h }

  test('answers its pages and server routes, and calls next() for a path it doesn\'t own (no 404.html)', async () => {
    const { origin } = await start(await createMiddleware(root))
    expect(await (await fetch(`${origin}/`)).text()).toContain('Home</h1>')
    const echo = await fetch(`${origin}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' })
    expect(await echo.json()).toEqual({ got: { a: 1 } })
    const other = await fetch(`${origin}/healthz`)
    expect([other.status, other.headers.get('x-host'), await other.text()]).toEqual([200, '1', 'host /healthz'])
  })

  test('notFound: true answers the 404 page instead; static: false leaves files to the host', async () => {
    const a = await start(await createMiddleware(root, { notFound: true }))
    const missing = await fetch(`${a.origin}/healthz`)
    expect([missing.status, (await missing.text()).includes('Nothing here')]).toEqual([404, true])
    const b = await start(await createMiddleware(root, { static: false }))
    expect((await fetch(`${b.origin}/`)).headers.get('x-host')).toBe('1') // the page's file is the host's to serve
    expect((await fetch(`${b.origin}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '1' })).status).toBe(200)
  })

  test('a POST after a JSON body parser reaches the endpoint with its body', async () => {
    const { origin } = await start(await createMiddleware(root), { parse: true })
    const echo = await fetch(`${origin}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"b":[2]}' })
    expect(await echo.json()).toEqual({ got: { b: [2] } })
    const multipart = await fetch(`${origin}/api/echo`, { method: 'POST', headers: { 'content-type': 'multipart/form-data; boundary=x' }, body: '--x--' })
    expect([multipart.status, multipart.headers.get('content-type')]).toEqual([500, 'application/problem+json'])
    expect((await multipart.json()).detail).toContain('mount clarusjs before body parsers')
  })

  test('mounted at its base (app.use(\'/docs\', …) for base /docs/) it serves there; elsewhere, a located error', async () => {
    const ok = await start(await createMiddleware(docsRoot), { at: '/docs' })
    expect(await (await fetch(`${ok.origin}/docs/`)).text()).toContain('Home</h1>')
    expect((await fetch(`${ok.origin}/docs/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '3' })).status).toBe(200)
    expect(await (await fetch(`${ok.origin}/docs/elsewhere`)).text()).toBe('host /docs/elsewhere')
    const wrong = await start(await createMiddleware(docsRoot), { at: '/site' })
    expect((await fetch(`${wrong.origin}/site/`)).status).toBe(500)
    expect(wrong.errors[0]).toMatch(/mounted at \/site.*base is \/docs\//)
  })
})

// #1626: the host's request objects reach load(), guards and endpoints as platform: { req, res }
test('#1626: through the middleware (and createListener()), a guard, a load() and an endpoint read platform.req', async () => {
  const user = "(platform as { req?: { headers: Record<string, string> } } | undefined)?.req?.headers['x-user']"
  const root = await built('/', {
    'src/pages/me.tscl': '<script lang="ts">const props = defProps<{ who: string }>()</script>\n<p id="who">{{ props.who }}</p>',
    'src/pages/me.load.ts': `export function load({ platform }) { return { who: ${user} } }`,
    'src/pages/api/who.ts': `export function GET({ platform }) { return new Response(${user}) }`,
    'src/pages/admin/index.tscl': '<h1>Admin</h1>',
    'src/pages/admin/+guard.ts': `export function guard({ platform }) { if (${user} !== 'ada') return new Response('no', { status: 403 }) }`,
  }, { '/me': 'server', '/admin/*': 'server' })
  const { createListener } = await import('../../src/node/serve.ts')
  for (const mw of [await createMiddleware(root), await createListener(root)]) {
    const { origin, close } = await host(mw as Middleware)
    try {
      const as = { headers: { 'x-user': 'ada' } }
      expect(await (await fetch(`${origin}/api/who`, as)).text()).toBe('ada')
      expect(await (await fetch(`${origin}/me`, as)).text()).toContain('>ada</p>')
      expect((await fetch(`${origin}/admin/`, as)).status).toBe(200)
      expect((await fetch(`${origin}/admin/`)).status).toBe(403)
    } finally { await close() }
  }
}, 120_000)

test('#1626: vite dev and vite preview pass the same { req, res } as platform', async () => {
  const { createServer: devServer, preview } = await import('vite')
  const root = await built('/', { 'src/pages/api/who.ts': "export function GET({ platform }) { return new Response(String(platform?.req?.headers['x-user'] && typeof platform.res.setHeader)) }" })
  const as = { headers: { 'x-user': 'ada' } }
  const dev = await devServer({ root, configFile: false, customLogger: quiet, server: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
  await dev.listen()
  const shown = await preview({ root, configFile: false, customLogger: quiet, preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
  try {
    for (const url of [dev.resolvedUrls!.local[0]!, shown.resolvedUrls!.local[0]!]) expect(await (await fetch(`${url}api/who`, as)).text()).toBe('function')
  } finally { await Promise.all([dev.close(), shown.close()]) }
}, 120_000)

// A host's own guard in front (app.use('/admin', auth)) matches the path as sent: one that only normalizes to /admin
// (dot segments, doubled slashes, an escaped letter) would get past it, then be served as /admin. Refused instead.
test('#1625: as a middleware, a path that only normalizes to another (/x/../admin, //admin, /%61dmin) is refused with 400', async () => {
  const root = await built('/', { 'src/pages/admin/index.tscl': '<h1>Admin</h1>', 'src/pages/admin/secret.tscl': '<h1>Secret</h1>' })
  const { origin, close } = await host(await createMiddleware(root))
  const { request } = await import('node:http')
  const status = (path: string) => new Promise<number>((done, fail) => request({ host: '127.0.0.1', port: new URL(origin).port, path }, (r) => { r.resume(); done(r.statusCode!) }).on('error', fail).end())
  try {
    // and an escaped slash or backslash (#1711 review): /admin%2fsecret/ misses a host's /admin guard
    for (const path of ['/x/../admin/', '//admin/', '/%61dmin/', '/admin/./', '/admin%2fsecret/', '/admin%2Fsecret/', '/admin%5csecret/']) expect([path, await status(path)]).toEqual([path, 400])
    expect(await status('/admin')).toBe(200)
    expect(await status('/admin/')).toBe(301) // one URL per page: to /admin
    expect(await status('/admin/secret.html')).toBe(301) // its static-host copy: to /admin/secret, where a guard sees it
    expect(await status('/files/my%20doc')).toBe(200) // an escaped space is no other path: left to the host (next())
  } finally { await close() }
}, 120_000)

// Review: createListener() is as it was: it reads req.url (a host's rewrite of it, or a mount, as before), never
// req.originalUrl; the mount check is the middleware's.
test('#1625 review: createListener() reads req.url as before, even mounted Express-style at a path', async () => {
  const root = await built()
  const { createListener } = await import('../../src/node/serve.ts')
  const { origin, close } = await host((await createListener(root)) as Middleware, { at: '/site' })
  try {
    const home = await fetch(`${origin}/site/`)
    expect([home.status, (await home.text()).includes('Home</h1>')]).toEqual([200, true])
  } finally { await close() }
}, 120_000)

// #2154: a cookie a middleware in front set on the Node response (a session middleware) goes out with the answer: that
// answer is never public, whatever it said, as one that sets a cookie itself isn't (#1947)
test('#2154: a Set-Cookie set on res before the middleware makes a public answer private', async () => {
  const root = await built('/', {
    'src/pages/api/public.ts': "export function GET() { return new Response('ok', { headers: { 'cache-control': 'public, max-age=60, s-maxage=600', 'cdn-cache-control': 'max-age=600' } }) }",
    'src/pages/terms.tscl': '<h1>Terms</h1>',
    'src/pages/terms.load.ts': "export function load({ cache }) { cache('public, max-age=60'); return {} }",
  }, { '/terms': 'server' })
  const site = await createMiddleware(root)
  const server = createServer((req, res) => { res.setHeader('set-cookie', 'sid=1; HttpOnly'); void site(req, res, () => res.writeHead(404).end()) })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    const at = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`
    const api = await fetch(at('/api/public'))
    expect(api.headers.get('set-cookie')).toMatch(/^sid=1/)
    expect(api.headers.get('cache-control')).toBe('private, max-age=60')
    expect(api.headers.get('cdn-cache-control')).toBe(null)
    const page = await fetch(at('/terms'))
    expect(page.headers.get('set-cookie')).toMatch(/^sid=1/)
    expect(page.headers.get('cache-control')).toBe('private, max-age=60')
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}, 120_000)

// #2154 review: the cookie set when the headers go out (express-session's on-headers hook) counts too; and a CDN's own
// cache header a middleware in front put on res is taken off when a cookie goes out
test('#2154: a cookie set as the headers are written, or beside a CDN cache header on res, still makes the answer private', async () => {
  const root = await built('/', {
    'src/pages/api/public.ts': "export function GET() { return new Response('ok', { headers: { 'cache-control': 'public, max-age=60' } }) }",
    'src/pages/api/empty.ts': 'export function GET() { return new Response(null, { status: 204 }) }',
  })
  const site = await createMiddleware(root)
  const server = createServer((req, res) => {
    if (req.url!.includes('raw')) {
      // a hook handing writeHead its own headers, as an object or as a raw array, with nothing set on res before (review)
      const writeHead = res.writeHead
      const fields = { 'set-cookie': 'sid=3', 'cache-control': 'public, max-age=60', 'cdn-cache-control': 'max-age=600' }
      const raw = req.url!.includes('array')
      res.writeHead = function (this: typeof res, status: number) { return (writeHead as Function).call(this, status, raw ? Object.entries(fields).flat() : fields) } as typeof res.writeHead
      req.url = '/api/empty'
    } else if (req.url!.includes('late')) {
      const writeHead = res.writeHead
      res.writeHead = function (this: typeof res, ...args: Parameters<typeof res.writeHead>) { this.setHeader('set-cookie', 'sid=2'); return writeHead.apply(this, args) } as typeof res.writeHead
      req.url = '/api/public'
    } else {
      res.setHeader('set-cookie', 'sid=1')
      res.setHeader('cdn-cache-control', 'max-age=600')
    }
    void site(req, res, () => res.writeHead(404).end())
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    const at = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`
    const late = await fetch(at('/late'))
    expect(late.headers.get('set-cookie')).toBe('sid=2')
    expect(late.headers.get('cache-control')).toBe('private, max-age=60')
    for (const path of ['/raw', '/raw-array']) {
      const raw = await fetch(at(path))
      expect(raw.status, path).toBe(204)
      expect(raw.headers.get('set-cookie'), path).toBe('sid=3')
      expect(raw.headers.get('cache-control'), path).toMatch(/^private\b/)
      expect(raw.headers.get('cache-control'), path).not.toMatch(/public/)
      expect(raw.headers.get('cdn-cache-control'), path).toBe(null)
    }
    const edge = await fetch(at('/api/public'))
    expect(edge.headers.get('cache-control')).toBe('private, max-age=60')
    expect(edge.headers.get('cdn-cache-control')).toBe(null)
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}, 120_000)

// review: with no header on res at all (no _headers rules), Node writes a hook's writeHead() headers as they are
test('#2154: a hook\'s own headers to writeHead(), with no other header set, still make the answer private', async () => {
  const root = await built('/', { 'src/pages/api/empty.ts': 'export function GET() { return new Response(null, { status: 204 }) }' }, {}, { headers: false })
  const site = await createMiddleware(root)
  const server = createServer((req, res) => {
    const writeHead = res.writeHead
    res.writeHead = function (this: typeof res, status: number) { return (writeHead as Function).call(this, status, { 'set-cookie': 'sid=4', 'cache-control': 'public, max-age=60', 'cdn-cache-control': 'max-age=600' }) } as typeof res.writeHead
    void site(req, res, () => res.writeHead(404).end())
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/empty`)
    expect(res.status).toBe(204)
    expect(res.headers.get('set-cookie')).toBe('sid=4')
    expect(res.headers.get('cache-control')).toMatch(/^private\b/)
    expect(res.headers.get('cache-control')).not.toMatch(/public/)
    expect(res.headers.get('cdn-cache-control')).toBe(null)
    expect(res.headers.get('x-clarusjs')).toBe(null)
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}, 120_000)
