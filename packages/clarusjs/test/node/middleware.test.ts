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

async function built(base = '/') {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-mw-'))
  const files: Record<string, string> = {
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': 'export async function POST({ request }) { return Response.json({ got: await request.json() }) }',
    'src/pages/404.tscl': '<h1>Nothing here</h1>',
  }
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  await (await createBuilder({ root, base, configFile: false, customLogger: quiet, plugins: [clarusjs()] })).buildApp()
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
