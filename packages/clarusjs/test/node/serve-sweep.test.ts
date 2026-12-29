// The second audit sweep's serve findings (#2071), one test or more per issue.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'
import { createListener, serve } from '../../src/node/serve.ts'

const HANDLER = resolve(import.meta.dirname, '../../src/server/handler.ts')

// A dist/ by hand: client files, and a server entry built on the real createHandler.
function dist(files: Record<string, string | Buffer>, server?: string) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-probe-'))
  for (const [path, text] of Object.entries(files)) { mkdirSync(resolve(root, 'dist/client', path, '..'), { recursive: true }); writeFileSync(resolve(root, 'dist/client', path), text) }
  if (server) { mkdirSync(resolve(root, 'dist/server'), { recursive: true }); writeFileSync(resolve(root, 'dist/server/index.mjs'), server) }
  return root
}
const servers: Server[] = []
afterEach(async () => { for (const s of servers.splice(0)) { s.closeAllConnections(); await new Promise((d) => s.close(d)) } })
async function listen(root: string, options = {}) {
  const site = await createListener(root, options)
  const server = createServer((req, res) => void site(req, res))
  servers.push(server)
  await new Promise<void>((d) => server.listen(0, '127.0.0.1', d))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}
const raw = (base: string, path: string, headers: Record<string, string> = {}, method = 'GET') => new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((done, fail) => {
  const req = httpRequest(base + path, { method, headers }, (res) => { let body = ''; res.setEncoding('latin1'); res.on('data', (c) => (body += c)); res.on('end', () => done({ status: res.statusCode!, headers: res.headers, body })) })
  req.on('error', fail).end()
})

const appWithCookie = `
import { createHandler } from ${JSON.stringify(HANDLER)}
const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<p>x</p>' }) }, {
  endpoints: { '/src/pages/api/login.ts': async () => ({ GET: ({ cookies }) => { cookies.set('session', 'secret'); return new Response('ok') } }) },
})
export default { fetch: h.fetch, isServerPath: h.isServerPath, serverRoutes: h.serverRoutes, base: '/' }
`
test('#1995 a _headers CDN cache rule never reaches an answer that sets a cookie (the handler drops the answer\'s own)', async () => {
  const root = dist({ 'index.html': '<p>x</p>', '_headers': '/api/*\n  CDN-Cache-Control: public, max-age=600\n  Surrogate-Control: max-age=600\n' }, appWithCookie)
  const base = await listen(root)
  const r = await raw(base, '/api/login')
  expect(r.headers['set-cookie']).toBeTruthy()
  expect(r.headers['cdn-cache-control']).toBeUndefined()
  expect(r.headers['surrogate-control']).toBeUndefined()
})

test('#1995 a _headers Cache-Control rule doesn\'t make a cookie-setting answer shareable either', async () => {
  const root = dist({ 'index.html': '<p>x</p>', '_headers': '/api/*\n  Cache-Control: public, max-age=600\n  X-Kept: yes\n' }, appWithCookie)
  const r = await raw(await listen(root), '/api/login')
  expect(r.headers['cache-control'] ?? '').not.toMatch(/public/)
  expect(r.headers['x-kept']).toBe('yes')
})

test('#1995 the generated withHeaders (Netlify, Cloudflare) leaves cache rules off a cookie-setting answer', async () => {
  const { headersCode } = await import('../../src/vite/headers.ts')
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-h-'))
  writeFileSync(resolve(dir, '_headers'), '/api/*\n  CDN-Cache-Control: public, max-age=600\n  Netlify-CDN-Cache-Control: max-age=600\n  Cache-Control: public, max-age=60\n  X-Kept: yes\n')
  const withHeaders = new Function(`${headersCode(dir)}\nreturn withHeaders`)() as (r: Response, p: string) => Response
  const out = withHeaders(new Response('ok', { headers: { 'set-cookie': 'session=1' } }), '/api/login')
  expect([...out.headers.keys()].filter((h) => /cache|surrogate/.test(h))).toEqual([])
  expect(out.headers.get('x-kept')).toBe('yes')
  const shared = withHeaders(new Response('ok'), '/api/list')
  expect(shared.headers.get('cdn-cache-control')).toBe('public, max-age=600')
})

test('#1995 vite preview takes the cache rules back off a personal answer (dropCacheRules)', async () => {
  const { dropCacheRules } = await import('../../src/vite/headers.ts')
  const headers = new Map([['cdn-cache-control', 'max-age=600'], ['surrogate-control', 'max-age=1'], ['cache-control', 'public'], ['x-kept', 'yes']])
  const ruled = new Map(headers)
  const res = { getHeaderNames: () => [...headers.keys()], getHeader: (n: string) => headers.get(n), removeHeader: (n: string) => void headers.delete(n) }
  dropCacheRules(res, new Response('ok'), ruled)
  expect(headers.size).toBe(4) // not personal: kept
  dropCacheRules(res, new Response('ok', { headers: { 'cache-control': 'private, no-store' } }), ruled)
  expect([...headers.keys()]).toEqual(['x-kept'])
})

test('#1995 review: a cache header the endpoint wrote on the Node response stays, only the rules\' go', async () => {
  const { dropCacheRules } = await import('../../src/vite/headers.ts')
  // the rules set both; the endpoint then set its own Cache-Control and a cookie on platform.res
  const ruled = new Map([['cdn-cache-control', 'max-age=600'], ['cache-control', 'public, max-age=60']])
  const headers = new Map([...ruled, ['cache-control', 'private, no-store'], ['set-cookie', 'a=1']])
  dropCacheRules({ getHeaderNames: () => [...headers.keys()], getHeader: (n: string) => headers.get(n), removeHeader: (n: string) => void headers.delete(n) }, new Response('ok'), ruled)
  expect(Object.fromEntries(headers)).toEqual({ 'cache-control': 'private, no-store', 'set-cookie': 'a=1' })
})

test('#1995 a cookie set on the Node response itself (a middleware in front) makes the answer personal too', async () => {
  const { dropCacheRules } = await import('../../src/vite/headers.ts')
  const headers = new Map([['cdn-cache-control', 'max-age=600'], ['set-cookie', 'a=1']])
  dropCacheRules({ getHeaderNames: () => [...headers.keys()], getHeader: (n: string) => headers.get(n), removeHeader: (n: string) => void headers.delete(n) }, new Response('ok'), new Map([['cdn-cache-control', 'max-age=600']]))
  expect([...headers.keys()]).toEqual(['set-cookie'])
  // clarusjs serve: a route that sets its cookie on the platform's res
  const app = `
import { createHandler } from ${JSON.stringify(HANDLER)}
const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<p>x</p>' }) }, {
  endpoints: { '/src/pages/api/login.ts': async () => ({ GET: (ctx) => { ctx.platform.res.setHeader('set-cookie', 'session=1'); return new Response('ok') } }) },
})
export default { fetch: h.fetch, isServerPath: h.isServerPath, serverRoutes: h.serverRoutes, base: '/' }
`
  const root = dist({ 'index.html': '<p>x</p>', '_headers': '/api/*\n  CDN-Cache-Control: public, max-age=600\n' }, app)
  const r = await raw(await listen(root), '/api/login')
  expect(r.headers['set-cookie']).toBeTruthy()
  expect(r.headers['cdn-cache-control']).toBeUndefined()
})

test('#2000 an upload the client abandons halfway is not reported to handleError (Node, through serve)', async () => {
  const g = globalThis as { __probeErrors?: unknown[]; __probeReading?: boolean }
  g.__probeErrors = []
  g.__probeReading = false
  const root = dist({ 'index.html': '<p>x</p>' }, `
import { createHandler } from ${JSON.stringify(HANDLER)}
const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<p>x</p>' }) }, {
  endpoints: { '/src/pages/api/up.ts': async () => ({ POST: async ({ request }) => { globalThis.__probeReading = true; return new Response(await request.text()) } }) },
  hooks: { handleError: ({ error }) => { globalThis.__probeErrors.push(error) } },
})
export default { fetch: h.fetch, isServerPath: h.isServerPath, serverRoutes: h.serverRoutes, base: '/' }
`)
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const base = await listen(root)
  // Abandoned only once the endpoint is reading the body (#2000 review): a connection that failed earlier fails the test
  await new Promise<void>((done, fail) => {
    let left = false
    const req = httpRequest(base + '/api/up', { method: 'POST', headers: { 'content-length': '100000' } })
    req.on('error', (e) => (left ? done() : fail(e)))
    req.write('x'.repeat(10))
    const leave = () => { if (!g.__probeReading) return void setTimeout(leave, 10); left = true; req.destroy(); setTimeout(done, 300) }
    leave()
  })
  expect(g.__probeReading).toBe(true)
  await new Promise((r) => setTimeout(r, 300))
  err.mockRestore()
  expect(g.__probeErrors.map(String)).toEqual([])
})

test('#2003 an ORIGIN that is not a URL stops startup naming it, instead of a 500 on every server route', async () => {
  const root = dist({ 'index.html': '<p>x</p>' }, appWithCookie)
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  let failed: unknown
  let status = 0
  try {
    const base = await listen(root, { origin: 'example.com' })
    status = (await raw(base, '/api/login')).status
  } catch (e) { failed = e }
  err.mockRestore()
  expect(status, 'served').not.toBe(500)
  expect(String(failed)).toMatch(/origin/i)
})

test('#2004 PORT that is empty or not a number stops serve() naming PORT (not a random port, not Node\'s options.port)', async () => {
  const root = dist({ 'index.html': '<p>x</p>' })
  for (const value of ['', 'abc', '3000x']) {
    vi.stubEnv('PORT', value)
    let server: Server | undefined
    let failed: unknown
    try { server = await serve({ root, host: '127.0.0.1' }) } catch (e) { failed = e }
    if (server) { servers.push(server) }
    vi.unstubAllEnvs()
    expect(server, `PORT=${JSON.stringify(value)} listened on ${server && (server.address() as AddressInfo).port}`).toBeUndefined()
    expect(String(failed)).toMatch(/PORT/)
  }
})

test('#2004 a port option that is no port stops serve() naming it', async () => {
  const root = dist({ 'index.html': '<p>x</p>' })
  for (const port of [NaN, -1, 70000, 1.5]) await expect(serve({ root, host: '127.0.0.1', port })).rejects.toThrow(/port .* is not a port/)
})

test('#2008 a 304 for a file with precompressed copies carries Vary: Accept-Encoding, as its 200 does', async () => {
  const js = 'console.log(1)'.repeat(100)
  const root = dist({ 'app.js': js, 'app.js.gz': gzipSync(js) })
  const base = await listen(root)
  const ok = await raw(base, '/app.js', { 'accept-encoding': 'gzip' })
  expect(ok.headers.vary).toBe('Accept-Encoding')
  const again = await raw(base, '/app.js', { 'accept-encoding': 'gzip', 'if-none-match': String(ok.headers.etag) })
  expect(again.status).toBe(304)
  expect(again.headers.vary).toBe('Accept-Encoding')
})

test('#2009 a POST to a static file is 405 with Allow, not 404', async () => {
  const root = dist({ 'notes.txt': 'hi', 'index.html': '<p>x</p>' })
  const base = await listen(root)
  const r = await raw(base, '/notes.txt', {}, 'POST')
  expect(r.status).toBe(405)
  expect(r.headers.allow).toBe('GET, HEAD')
  expect((await raw(base, '/missing.txt', {}, 'POST')).status).toBe(404)
})

test('#2004 review: clarusjs serve --port that is no whole number names it as given', async () => {
  const { spawnSync } = await import('node:child_process')
  const cli = resolve(import.meta.dirname, '../../src/cli/index.ts')
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, 'serve', '.', '--port', '0.5'], { encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(run.stderr).toContain('port "0.5" is not a port')
})
