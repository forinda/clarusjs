// #600: `clarusjs serve` / serve() from clarusjs/node runs a built site on any Node host: files with cache headers,
// server routes through the built handler, the headers the build wrote to _headers, and the 404 page.
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { get, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createBuilder, preview } from 'vite'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createListener, serve, stop } from '../../src/node/serve.ts'
import { headersCode, headersFor, parseHeaders } from '../../src/vite/headers.ts'
import clarusjs, { type ClarusOptions } from '../../src/vite/plugin.ts'
import { unscoped } from '../helpers.ts'

function site(pages: Record<string, string>) {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-serve-'))
  for (const [path, text] of Object.entries(pages)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
async function build(root: string, options: ClarusOptions, base = '/') {
  await (await createBuilder({ root, base, configFile: false, customLogger: quiet, plugins: [clarusjs(options)] })).buildApp()
}
const pages = {
  'src/pages/index.tscl': '<h1>Home</h1>\n<script>let n = state(0)</script>\n<button (click)="n++">{{ n }}</button>',
  'src/pages/time.tscl': '<h1>Rendered per request</h1>',
  'src/pages/api/ping.ts': "export function GET() { return Response.json({ pong: true }, { headers: { 'x-from': 'endpoint' } }) }",
  'src/pages/404.tscl': '<h1>Nothing here</h1>',
  'src/pages/guide/intro.tscl': '<h1>Intro</h1>',
  'public/notes.txt': 'plain text',
}

describe('serve(): a built site', () => {
  let root: string
  let url: (path: string) => string
  let close: () => Promise<void>
  beforeAll(async () => {
    root = site(pages)
    await build(root, { routes: { '/time': 'server' }, compress: true, headers: { '/*': { 'X-Frame-Options': 'DENY' }, '/api/*': { 'Cache-Control': 'no-store' }, '/notes.txt': { 'X-Robots-Tag': 'noindex' }, '/time': { 'X-Rendered': 'per-request', 'Cache-Control': 'public, max-age=60' } } })
    const server = await serve({ root, port: 0, host: '127.0.0.1' })
    const { port } = server.address() as AddressInfo
    url = (path) => `http://127.0.0.1:${port}${path}`
    close = () => new Promise((done) => server.close(() => done()))
  }, 120_000)
  afterAll(() => close?.())

  test('a page: HTML, revalidated (no-cache with an ETag), with the default and configured headers', async () => {
    const res = await fetch(url('/'))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-cache')
    expect(res.headers.get('etag')).toMatch(/^W\/".+"$/)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(unscoped(await res.text())).toContain('<h1>Home</h1>')
    // Same ETag again: 304, no body.
    const again = await fetch(url('/'), { headers: { 'if-none-match': res.headers.get('etag')! } })
    expect(again.status).toBe(304)
    expect(await again.text()).toBe('')
  })

  test('hashed assets are immutable; precompressed copies answer when the client accepts them', async () => {
    const asset = readdirSync(resolve(root, 'dist/client/assets')).find((f) => f.endsWith('.js'))!
    const res = await fetch(url(`/assets/${asset}`), { headers: { 'accept-encoding': 'br' } })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(res.headers.get('vary')).toBe('Accept-Encoding')
    expect(res.headers.get('content-encoding')).toBe('br')
    // fetch decodes it: the same text as the file.
    expect(await res.text()).toBe(readFileSync(resolve(root, 'dist/client/assets', asset), 'utf8'))
    const plain = await fetch(url('/notes.txt'), { headers: { 'accept-encoding': 'identity' } })
    expect(plain.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(plain.headers.get('content-encoding')).toBe(null)
    expect(await plain.text()).toBe('plain text')
  })

  test('a path written another way (//, ..) gets the headers of the file it serves', async () => {
    // fetch() normalizes dot segments; a raw request doesn't.
    const raw = (path: string) => new Promise<import('node:http').IncomingMessage>((done, fail) => get(url(path), done).on('error', fail))
    for (const path of ['//notes.txt', '/assets/../notes.txt', '/a/%2e%2e/notes.txt']) {
      const res = await raw(path)
      res.resume()
      expect(res.statusCode, path).toBe(200)
      expect(res.headers['x-robots-tag'], path).toBe('noindex')
    }
  })

  test('a server route written another way reaches the handler as the path it was checked as, with its headers', async () => {
    const raw = (path: string) => new Promise<{ status?: number; headers: import('node:http').IncomingHttpHeaders; body: string }>((done, fail) => get(url(path), (res) => {
      let body = ''
      res.on('data', (c) => (body += c)).on('end', () => done({ status: res.statusCode, headers: res.headers, body }))
    }).on('error', fail))
    for (const path of ['//api/ping', '/x/../api/ping', '/api/%2e/ping']) {
      const res = await raw(path)
      expect(res.status, path).toBe(200)
      expect(JSON.parse(res.body), path).toEqual({ pong: true })
      expect(res.headers['cache-control'], path).toBe('no-store')
    }
    // Encoded slashes that would make a different path once decoded: refused, not guessed at.
    expect((await raw('/x/..%2fapi/ping')).status).toBe(400)
  })

  test('SEO: every build writes a page as <path>.html too, with no host plugin: static hosts serve /guide/intro, not a redirect to /guide/intro/', () => {
    const client = resolve(root, 'dist/client')
    expect(readFileSync(resolve(client, 'guide/intro.html'), 'utf8')).toBe(readFileSync(resolve(client, 'guide/intro/index.html'), 'utf8'))
    expect(readdirSync(client)).not.toContain('.html') // the root has no copy
  })

  test('SEO: a page or server route asked for with a trailing slash is a 301 to its one URL, without it, query kept', async () => {
    for (const [path, to] of [['/guide/intro/', '/guide/intro'], ['/time/?a=1', '/time?a=1'], ['/api/ping/', '/api/ping']]) {
      const res = await fetch(url(path!), { redirect: 'manual' })
      expect(res.status, path).toBe(301)
      expect(res.headers.get('location'), path).toBe(to)
    }
    expect((await fetch(url('/guide/intro'), { redirect: 'manual' })).status).toBe(200)
    // Security: a page's <path>.html copy (for static hosts) is a 301 to the page, never served: a host's guard on
    // /guide and the page's _headers rules see the one path, and search engines one URL
    const copy = await fetch(url('/guide/intro.html?x=1'), { redirect: 'manual' })
    expect([copy.status, copy.headers.get('location')]).toEqual([301, '/guide/intro?x=1'])
    // a page's own file asked for by name, and its compressed copies: to the page (the root's to /)
    for (const [p, to] of [['/guide/intro/index.html', '/guide/intro'], ['/guide/intro/index.html.br', '/guide/intro'], ['/guide/intro/INDEX.HTML.gz', '/guide/intro'], ['/index.html?a=1', '/?a=1']]) {
      const r = await fetch(url(p!), { redirect: 'manual' })
      expect([p, r.status, r.headers.get('location')]).toEqual([p, 301, to])
    }
    // and its precompressed copies (compress: true), asked for by name
    for (const p of ['/guide/intro.html.br', '/guide/intro.html.gz']) {
      const r = await fetch(url(p), { redirect: 'manual' })
      expect([p, r.status, r.headers.get('location')]).toEqual([p, 301, '/guide/intro'])
    }
    expect((await fetch(url('/'), { redirect: 'manual' })).status).toBe(200) // the root keeps its slash
    expect((await fetch(url('/nothing/'), { redirect: 'manual' })).status).toBe(404) // not ours: not redirected
    // A write keeps its method and body: not redirected
    expect((await fetch(url('/api/ping/'), { method: 'POST', redirect: 'manual' })).status).not.toBe(301)
  })

  test('server routes and endpoints go to the built handler, with the configured headers', async () => {
    const page = await fetch(url('/time'))
    expect(page.status).toBe(200)
    expect(unscoped(await page.text())).toContain('<h1>Rendered per request</h1>')
    expect(page.headers.get('x-frame-options')).toBe('DENY')
    // A rule's headers on its path's slash form too, which is answered the same.
    for (const path of ['/time', '/time/']) expect((await fetch(url(path))).headers.get('x-rendered'), path).toBe('per-request')
    // A rule's Cache-Control doesn't replace the private one a server route's answer carries.
    expect(page.headers.get('cache-control')).toBe('private, no-store')
    const api = await fetch(url('/api/ping'))
    expect(await api.json()).toEqual({ pong: true })
    expect(api.headers.get('x-from')).toBe('endpoint')
    expect(api.headers.get('cache-control')).toBe('no-store')
  })

  test('anything else: the 404 page with status 404; HEAD has no body; a bad escape is 400; nothing outside dist/client', async () => {
    const res = await fetch(url('/missing'))
    expect(res.status).toBe(404)
    expect(await res.text()).toContain('Nothing here')
    const head = await fetch(url('/'), { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect((await fetch(url('/%E0%A4%A'))).status).toBe(400)
    // Host files in any case: Windows and macOS file systems ignore it.
    for (const path of ['/%2e%2e/package.json', '/_headers', '/_HEADERS', '/_Headers', '/_worker.js/index.js', '/_WORKER.JS/index.js', '/_routes.json']) expect((await fetch(url(path))).status, path).toBe(404)
    expect((await fetch(url('/..%2fpackage.json'))).status).toBe(400)
  })
})

test('serve(): under a base, pages answer at it and nothing outside it', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Docs home</h1>', 'src/pages/guide.tscl': '<h1>Guide</h1>' })
  await build(root, {}, '/docs/')
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    expect(await (await fetch(`http://127.0.0.1:${port}/docs/`)).text()).toContain('Docs home')
    expect(await (await fetch(`http://127.0.0.1:${port}/docs/guide`)).text()).toContain('Guide')
    expect((await fetch(`http://127.0.0.1:${port}/guide`)).status).toBe(404)
    // The base as sent, not decoded: /%64ocs/ isn't /docs/.
    expect((await fetch(`http://127.0.0.1:${port}/%64ocs/guide`)).status).toBe(404)
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('serve(): without a build, a clear error', async () => {
  await expect(serve({ root: mkdtempSync(resolve(tmpdir(), 'clarus-serve-empty-')), port: 0 })).rejects.toThrow(/no .*dist[\\/]client.*run vite build first/)
})

test('vite build writes _headers (after public/_headers, base-prefixed); headers: false writes none; bad input fails', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'public/_headers': '/old/*\n  X-Robots-Tag: noindex\n' })
  await build(root, { headers: { '/blog/:slug': { 'X-Frame-Options': 'SAMEORIGIN' } } }, '/docs/')
  expect(readFileSync(resolve(root, 'dist/client/_headers'), 'utf8')).toBe(
    '/old/*\n  X-Robots-Tag: noindex\n' +
    '/docs/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n' +
    '/docs/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n' +
    '/docs/*index.frag.html\n  X-Robots-Tag: noindex\n' +
    '/docs/*__data.json\n  X-Robots-Tag: noindex\n' +
    '/docs/blog/:slug\n  X-Frame-Options: SAMEORIGIN\n', // a placeholder covers the pages' .html copies too
  )
  const none = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await build(none, { headers: false })
  expect(readdirSync(resolve(none, 'dist/client'))).not.toContain('_headers')
  await expect(build(none, { headers: { 'blog/*': { 'X-A': 'b' } } })).rejects.toThrow("clarusjs: headers['blog/*']: patterns start with /")
  await expect(build(none, { headers: { '/*': { 'X-A': 'b\nX-B: c' } } })).rejects.toThrow("clarusjs: headers['/*']['X-A']: names and values are one line")
}, 120_000)

test('vite preview sends the _headers headers too', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await build(root, { headers: { '/*': { 'X-Frame-Options': 'DENY' } } })
  const server = await preview({ root, configFile: false, logLevel: 'silent', preview: { port: 0 }, plugins: [clarusjs({ headers: { '/*': { 'X-Frame-Options': 'DENY' } } })] })
  try {
    const res = await fetch(server.resolvedUrls!.local[0]!)
    expect(res.headers.get('x-frame-options')).toBe('DENY')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  } finally {
    await server.close()
  }
}, 120_000)

test('SEO: vite preview answers a page asked for with a trailing slash with a 301 to it without, as serve does', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/guide/intro.tscl': '<h1>Intro</h1>' })
  await build(root, {}, '/docs/')
  const server = await preview({ root, base: '/docs/', configFile: false, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
  try {
    const at = (p: string) => fetch(new URL(p, server.resolvedUrls!.local[0]!).href, { redirect: 'manual' })
    const res = await at('/docs/guide/intro/?q=1')
    expect(res.status).toBe(301)
    expect(res.headers.get('location')).toBe('/docs/guide/intro?q=1')
    expect((await at('/docs/guide/intro')).status).toBe(200)
    expect((await at('/docs/')).status).toBe(200) // the base's root keeps its slash
    // Security: a path that isn't already canonical (//, \\, dot segments) is never redirected: //x would be another host
    const copy = await at('/docs/guide/intro.html')
    expect([copy.status, copy.headers.get('location')]).toEqual([301, '/docs/guide/intro'])
    for (const p of ['/docs//guide/intro/']) {
      const r = await at(p)
      expect(r.headers.get('location'), p).toBeNull()
    }
    // #1857 review: the page's own index.html (the root's too) and the copies' precompressed files, as serve answers them;
    // an escaped suffix is never cut in half (/guide%2f would go to /guide%2)
    for (const [p, to] of [['/docs/guide/intro/index.html', '/docs/guide/intro'], ['/docs/index.html', '/docs/'], ['/docs/guide/intro.html.br', '/docs/guide/intro']]) {
      const r = await at(p)
      expect([r.status, r.headers.get('location')], p).toEqual([301, to])
    }
    for (const p of ['/docs/guide/intro%2f', '/docs/guide/intro%2ehtml', '/docs/guide/intro/index%2ehtml']) {
      const r = await at(p)
      expect([r.status, r.headers.get('location')], p).toEqual([400, null])
    }
  } finally {
    await server.close()
  }
}, 120_000)

test('#1857 review: a public <path>.html of its own beside a page is served as it is, by serve and preview; an escaped suffix is never cut', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/guide.tscl': '<h1>Guide page</h1>', 'src/pages/about.tscl': '<h1>About</h1>', 'public/guide.html': '<p>my own file</p>' })
  await build(root, {})
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  const at = (p: string) => fetch(`http://127.0.0.1:${port}${p}`, { redirect: 'manual' })
  try {
    const own = await at('/guide.html')
    expect([own.status, await own.text()]).toEqual([200, '<p>my own file</p>'])
    // an escaped form of a page's URL: no redirect to make, and never the page served outside its rules (400)
    for (const p of ['/guide%2f', '/about/index%2ehtml', '/about/%69ndex.html', '/about%2ehtml']) {
      const r = await at(p)
      expect([r.status, r.headers.get('location')], p).toEqual([400, null])
    }
  } finally {
    await new Promise((done) => server.close(done))
  }
  const pv = await preview({ root, configFile: false, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
  try {
    const own = await fetch(new URL('/guide.html', pv.resolvedUrls!.local[0]!).href, { redirect: 'manual' })
    expect([own.status, await own.text()]).toEqual([200, '<p>my own file</p>'])
  } finally {
    await pv.close()
  }
}, 120_000)

test('SEO: a fragment and a client route\'s data file are noindex at every depth; the page is not', () => {
  const parsed = parseHeaders('/*index.frag.html\n  X-Robots-Tag: noindex\n/*__data.json\n  X-Robots-Tag: noindex\n')
  for (const p of ['/index.frag.html', '/guide/x/index.frag.html', '/__data.json', '/a/b/__data.json']) expect(headersFor(parsed, p).get('x-robots-tag'), p).toBe('noindex')
  for (const p of ['/', '/guide/x', '/guide/x/index.html']) expect(headersFor(parsed, p).get('x-robots-tag'), p).toBeUndefined()
})

test('header rules ignore case, as the file systems that serve /ADMIN/x as admin/x do', () => {
  const rules = parseHeaders('/admin/*\n  X-Robots-Tag: noindex\n')
  expect(headersFor(rules, '/ADMIN/secret.html').get('x-robots-tag')).toBe('noindex')
})

test('serve(): a full-URL (CDN) base serves assets only: pages are served at the root (#653)', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Docs home</h1>' })
  await build(root, {}, 'https://cdn.example.com/docs/')
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toContain('Docs home')
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('serve(): a streamed response is sent as it comes (an open event stream), and an unreadable file is a 500, not a crash', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/events.ts': `export function GET() {
  let n = 0
  const body = new ReadableStream({ pull(c) { if (n++ === 0) c.enqueue(new TextEncoder().encode('data: first\\n\\n')); else return new Promise(() => {}) } })
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}`,
    'public/secret.txt': 'x',
  })
  await build(root, {})
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    // The stream never ends: the first event arrives anyway.
    const controller = new AbortController()
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: controller.signal })
    const { value } = await res.body!.getReader().read()
    expect(new TextDecoder().decode(value)).toBe('data: first\n\n')
    controller.abort()
    if (process.platform !== 'win32' && process.getuid?.() !== 0) {
      chmodSync(resolve(root, 'dist/client/secret.txt'), 0o000)
      expect((await fetch(`http://127.0.0.1:${port}/secret.txt`).catch(() => ({ status: 0 }))).status).toBe(500)
      // Still serving.
      expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200)
    }
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('serve(): a response setting several cookies sends every Set-Cookie header', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/login.ts': `export function GET() {
  const headers = new Headers()
  headers.append('set-cookie', 'session=abc; HttpOnly; Path=/')
  headers.append('set-cookie', 'theme=dark; Path=/')
  return new Response('ok', { headers })
}`,
  })
  await build(root, {})
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    const cookies = await new Promise<string[] | undefined>((done, fail) => get(`http://127.0.0.1:${port}/api/login`, (res) => { res.resume(); done(res.headers['set-cookie']) }).on('error', fail))
    expect(cookies).toEqual(['session=abc; HttpOnly; Path=/', 'theme=dark; Path=/'])
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('serve(): request URLs use the site\'s address (site.url, ORIGIN or the origin option), not the Host header', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/where.ts': 'export function GET({ request }) { return new Response(request.url) }',
  })
  await build(root, { site: { url: 'https://site.example' } })
  const ask = (port: number) => new Promise<string>((done, fail) => get({ host: '127.0.0.1', port, path: '/api/where', headers: { host: 'elsewhere.example' } }, (res) => { let body = ''; res.on('data', (c) => (body += c)).on('end', () => done(body)) }).on('error', fail))
  for (const [options, expected] of [[{}, 'https://site.example/api/where'], [{ origin: 'https://other.example' }, 'https://other.example/api/where']] as const) {
    const server = await serve({ root, port: 0, host: '127.0.0.1', ...options })
    try {
      expect(await ask((server.address() as AddressInfo).port)).toBe(expected)
    } finally {
      await new Promise((done) => server.close(done))
    }
  }
}, 120_000)

test('serve(): no dotfiles (but .well-known) and nothing a link points to outside dist/client', async () => {
  const outside = mkdtempSync(resolve(tmpdir(), 'clarus-outside-'))
  writeFileSync(resolve(outside, 'secret.txt'), 'outside')
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'public/.env': 'KEY=1',
    'public/.git/HEAD': 'ref: x',
    'public/.well-known/security.txt': 'Contact: x',
  })
  await build(root, {})
  symlinkSync(resolve(outside, 'secret.txt'), resolve(root, 'dist/client/linked.txt'))
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  const status = (path: string) => new Promise<number>((done, fail) => get(`http://127.0.0.1:${port}${path}`, (res) => { res.resume(); done(res.statusCode!) }).on('error', fail))
  try {
    expect(await status('/.env')).toBe(404)
    expect(await status('/.git/HEAD')).toBe(404)
    expect(await status('/linked.txt')).toBe(404)
    expect(await status('/.well-known/security.txt')).toBe(200)
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('serve(): a request body over the limit ($BODY_LIMIT, else 1 MB) is refused with 413 before the route reads it', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': 'export async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }',
  })
  await build(root, {})
  process.env.BODY_LIMIT = '100'
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    const big = await fetch(`http://127.0.0.1:${port}/api/echo`, { method: 'POST', body: 'x'.repeat(101) })
    expect(big.status).toBe(413)
    expect(await (await fetch(`http://127.0.0.1:${port}/api/echo`, { method: 'POST', body: 'x'.repeat(100) })).text()).toBe('100')
    // #896: methods fetch can't build a Request for (TRACE, CONNECT) are 501, not a logged 500.
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const trace = await new Promise<number>((done, fail) => request({ host: '127.0.0.1', port, method: 'TRACE', path: '/api/echo' }, (res) => { res.resume(); done(res.statusCode!) }).on('error', fail).end())
    expect([trace, log.mock.calls.length]).toEqual([501, 0])
    log.mockRestore()
  } finally {
    delete process.env.BODY_LIMIT
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('createListener(): a BODY_LIMIT that is not a positive whole number fails at creation, naming it', async () => {
  process.env.BODY_LIMIT = '1.5MB'
  try {
    await expect(createListener(site({ 'src/pages/index.tscl': '<h1>Home</h1>' }))).rejects.toThrow('BODY_LIMIT must be a positive whole number of bytes, got "1.5MB"')
  } finally {
    delete process.env.BODY_LIMIT
  }
})

test("adapters' withHeaders(): a response's own Cache-Control wins over a _headers rule", async () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-headers-'))
  writeFileSync(resolve(dir, '_headers'), '/*\n  Cache-Control: public, max-age=60\n')
  const withHeaders = new Function(`${headersCode(dir)}\nreturn withHeaders`)() as (r: Response, path: string) => Response
  expect(withHeaders(new Response('x', { headers: { 'cache-control': 'private, no-store' } }), '/me').headers.get('cache-control')).toBe('private, no-store')
  expect(withHeaders(new Response('x'), '/about').headers.get('cache-control')).toBe('public, max-age=60')
})

test("adapters' withHeaders(): a WebSocket upgrade is answered as itself, its rules on its own headers (#2162)", () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-headers-'))
  writeFileSync(resolve(dir, '_headers'), '/*\n  X-Frame-Options: DENY\n')
  const withHeaders = new Function(`${headersCode(dir)}\nreturn withHeaders`)() as (r: Response, path: string) => Response
  // Node can't make a 101: a Response carrying a socket stands in for Cloudflare's WebSocketPair answer
  const upgrade = Object.assign(new Response(null), { webSocket: {} })
  const out = withHeaders(upgrade, '/api/ws')
  expect(out).toBe(upgrade)
  expect(out.headers.get('x-frame-options')).toBe('DENY')
})

test("adapters' withHeaders(): a header value no Response can hold still fails an ordinary answer, rather than dropping its rules (#2162)", () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'clarus-headers-'))
  writeFileSync(resolve(dir, '_headers'), '/*\n  X-Label: a\0b\n  X-Frame-Options: DENY\n')
  const withHeaders = new Function(`${headersCode(dir)}\nreturn withHeaders`)() as (r: Response, path: string) => Response
  expect(() => withHeaders(new Response('x'), '/')).toThrow()
})


// Hardening: with no origin configured, request URLs come from the Host header, so only expected hosts are served.
test('serve(): without an origin, only localhost, IP addresses and allowedHosts are served; with one, any Host', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/api/ping.ts': 'export function GET() { return new Response("pong") }' })
  await build(root, {})
  const statusFor = (port: number, host: string, path = '/') =>
    new Promise<number | undefined>((done, fail) => get({ host: '127.0.0.1', port, path, headers: { host } }, (res) => { res.resume(); done(res.statusCode) }).on('error', fail))
  const run = async (options: Parameters<typeof serve>[0], check: (port: number) => Promise<void>) => {
    const server = await serve({ root, port: 0, host: '127.0.0.1', ...options })
    try { await check((server.address() as AddressInfo).port) } finally { await new Promise((done) => server.close(done)) }
  }
  const env = { ALLOWED_HOSTS: process.env.ALLOWED_HOSTS, ORIGIN: process.env.ORIGIN }
  delete process.env.ALLOWED_HOSTS
  delete process.env.ORIGIN
  try {
    await run({}, async (port) => {
      for (const host of ['localhost', `localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`, '10.0.0.5', 'app.localhost']) {
        expect(await statusFor(port, host), host).toBe(200)
      }
      expect(await statusFor(port, 'example.com')).toBe(403)
      expect(await statusFor(port, `other.test:${port}`, '/api/ping')).toBe(403)
    })
    await run({ allowedHosts: ['example.com', '.example.org'] }, async (port) => {
      expect(await statusFor(port, 'example.com')).toBe(200)
      expect(await statusFor(port, 'www.example.com')).toBe(403)
      expect(await statusFor(port, 'example.org')).toBe(200)
      expect(await statusFor(port, 'docs.example.org:8080', '/api/ping')).toBe(200)
      expect(await statusFor(port, 'example.net')).toBe(403)
    })
    await run({ allowedHosts: true }, async (port) => expect(await statusFor(port, 'anything.test')).toBe(200))
    process.env.ALLOWED_HOSTS = 'a.test, b.test'
    await run({}, async (port) => {
      expect(await statusFor(port, 'b.test')).toBe(200)
      expect(await statusFor(port, 'c.test')).toBe(403)
    })
    process.env.ALLOWED_HOSTS = '*'
    await run({}, async (port) => expect(await statusFor(port, 'c.test')).toBe(200))
    delete process.env.ALLOWED_HOSTS
    // An origin is the trusted URL; Host isn't read for it (a proxy may send its own).
    await run({ origin: 'https://example.com' }, async (port) => expect(await statusFor(port, 'internal.test', '/api/ping')).toBe(200))
    process.env.ORIGIN = 'https://example.com'
    await run({}, async (port) => expect(await statusFor(port, 'internal.test')).toBe(200))
  } finally {
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
}, 120_000)

test('#1619: api.bodyLimit is the built site\'s limit, for the server and a defineHandler() without its own; BODY_LIMIT still wins', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': 'export async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }',
    'src/pages/api/typed.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = defineHandler({ body: { '~standard': { version: 1, vendor: 't', validate: (v) => ({ value: v }) } } }, ({ body }) => ({ n: body.length }))\n",
  })
  await build(root, { api: { bodyLimit: 3_000_000 } })
  const big = 'x'.repeat(2_000_000)
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  try {
    expect(await (await fetch(`http://127.0.0.1:${port}/api/echo`, { method: 'POST', body: big })).text()).toBe('2000000')
    const typed = await fetch(`http://127.0.0.1:${port}/api/typed`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: JSON.stringify(big) })
    expect(await typed.json()).toEqual({ n: 2_000_000 })
    expect((await fetch(`http://127.0.0.1:${port}/api/echo`, { method: 'POST', body: 'x'.repeat(3_000_001) })).status).toBe(413)
  } finally {
    await new Promise((done) => server.close(done))
  }
  process.env.BODY_LIMIT = '100'
  const small = await serve({ root, port: 0, host: '127.0.0.1' })
  try {
    expect((await fetch(`http://127.0.0.1:${(small.address() as AddressInfo).port}/api/echo`, { method: 'POST', body: 'x'.repeat(101) })).status).toBe(413)
  } finally {
    delete process.env.BODY_LIMIT
    await new Promise((done) => small.close(done))
  }
}, 120_000)

test('#1609: a route\'s own limit (defineHandler({ bodyLimit }), or a plain endpoint\'s exported config) may be above the site\'s, declared or streamed', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/echo.ts': 'export async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }',
    'src/pages/api/upload.ts': 'export const config = { bodyLimit: 5000 }\nexport async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }',
    'src/pages/api/typed.ts': "import { defineHandler } from 'clarusjs/server'\nexport const POST = defineHandler({ bodyLimit: 5000, body: { '~standard': { version: 1, vendor: 't', validate: (v) => ({ value: v }) } } }, ({ body }) => ({ n: body.length }))\n",
  })
  await build(root, { api: { bodyLimit: 1000 } })
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const at = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`
  const chunked = (n: number) => ({ duplex: 'half', body: new ReadableStream({ start(c) { for (let i = 0; i < n; i += 500) c.enqueue(new Uint8Array(Math.min(500, n - i)).fill(120)); c.close() } }) }) as RequestInit
  try {
    expect(await (await fetch(at('/api/upload'), { method: 'POST', body: 'x'.repeat(3000) })).text()).toBe('3000')
    expect(await (await fetch(at('/api/upload'), { method: 'POST', ...chunked(3000) })).text()).toBe('3000')
    expect((await fetch(at('/api/upload'), { method: 'POST', body: 'x'.repeat(5001) })).status).toBe(413)
    expect((await fetch(at('/api/upload'), { method: 'POST', ...chunked(6000) })).status).toBe(413)
    const typed = await fetch(at('/api/typed'), { method: 'POST', headers: { 'content-type': 'application/json', origin: at('') }, body: JSON.stringify('x'.repeat(3000)) })
    expect(await typed.json()).toEqual({ n: 3000 })
    expect((await fetch(at('/api/echo'), { method: 'POST', body: 'x'.repeat(3000) })).status).toBe(413)
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

test('#1609: a route\'s raised limit is looked up on the path fetch() routes on: an encoded path that reaches another route gets the site\'s', async () => {
  const echo = 'export async function POST({ request }) { return new Response(String((await request.arrayBuffer()).byteLength)) }'
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/upload.ts': `export const config = { bodyLimit: 5000 }\n${echo}`,
    'src/pages/api/[x].ts': echo,
  })
  await build(root, { api: { bodyLimit: 1000 } })
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const at = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`
  try {
    expect(await (await fetch(at('/api/upload'), { method: 'POST', body: 'x'.repeat(3000) })).text()).toBe('3000')
    expect((await fetch(at('/api/%75pload'), { method: 'POST', body: 'x'.repeat(3000) })).status).toBe(413)
  } finally {
    await new Promise((done) => server.close(done))
  }
}, 120_000)

describe('#1611: eventStream() through a real server', () => {
  const pages = {
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/events.ts': [
      "import { eventStream } from 'clarusjs/server'",
      'const g = (globalThis.__sse ??= {})',
      'export function GET() {',
      '  return eventStream(async ({ send, signal }) => {',
      '    signal.addEventListener("abort", () => { g.aborted = true })',
      "    send({ data: 'one' })",
      '    await new Promise((go) => { g.go = go })',
      "    send({ event: 'tick', id: '2', data: { n: 2 } })",
      '    await new Promise((stop) => signal.addEventListener("abort", stop))',
      '  })',
      '}',
      'export function POST() { g.go?.(); return new Response("ok") }',
    ].join('\n'),
    'src/pages/api/sse-state.ts': 'export const GET = () => Response.json({ aborted: !!globalThis.__sse?.aborted })',
  }
  // Each event arrives before the source sends the next: nothing (compression, buffering) holds it back.
  const run = async (origin: string) => {
    ;(globalThis as { __sse?: unknown }).__sse = undefined
    const gone = new AbortController()
    const res = await fetch(`${origin}/api/events`, { headers: { 'accept-encoding': 'gzip, br' }, signal: gone.signal })
    expect(res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    expect(res.headers.get('content-encoding')).toBeNull()
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
    // Reads until `text` has arrived (chunks may join or split): the stream opens with a comment line (#872).
    let got = ''
    const until = async (text: string) => {
      const stop = Date.now() + 3000
      while (!got.includes(text)) {
        const r = await Promise.race([reader.read(), new Promise<never>((_, no) => setTimeout(() => no(new Error('held back')), stop - Date.now()))])
        if (r.done) throw new Error(`stream ended before ${JSON.stringify(text)}; got ${JSON.stringify(got)}`)
        got += r.value
      }
    }
    await until('data: one\n\n')
    expect(got).toBe(':\n\ndata: one\n\n')
    await fetch(`${origin}/api/events`, { method: 'POST', headers: { origin } })
    await until('data: {"n":2}\n\n')
    expect(got).toBe(':\n\ndata: one\n\nevent: tick\nid: 2\ndata: {"n":2}\n\n')
    gone.abort()
    await vi.waitFor(async () => expect(await (await fetch(`${origin}/api/sse-state`)).json()).toEqual({ aborted: true }), { timeout: 3000 })
  }

  test('clarusjs serve', async () => {
    const root = site(pages)
    await build(root, {})
    const server = await serve({ root, port: 0, host: '127.0.0.1' })
    try {
      await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
    } finally {
      await new Promise((done) => server.close(done))
    }
  }, 120_000)

  test('vite preview', async () => {
    const root = site(pages)
    await build(root, {})
    const server = await preview({ root, configFile: false, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs()] })
    try {
      await run(server.resolvedUrls!.local[0]!.replace(/\/$/, ''))
    } finally {
      await server.close()
    }
  }, 120_000)
})

test('a refused request (body declared over the limit, TRACE) is answered with problem details (RFC 9457), as defineHandler()\'s are', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/api/echo.ts': 'export async function POST({ request }) { return new Response(await request.text()) }' })
  await build(root, { api: { bodyLimit: 1000 } })
  const check = async (origin: string) => {
    const big = await fetch(`${origin}/api/echo`, { method: 'POST', body: 'x'.repeat(2000) })
    expect(big.status).toBe(413)
    expect(big.headers.get('content-type')).toBe('application/problem+json')
    expect(await big.json()).toEqual({ type: 'about:blank', title: 'Payload too large', status: 413 })
    const trace = await new Promise<{ status?: number; type?: string; body: string }>((done) => {
      const r = request(`${origin}/api/echo`, { method: 'TRACE' }, (res) => { let body = ''; res.on('data', (c) => (body += c)).on('end', () => done({ status: res.statusCode, type: res.headers['content-type'], body })) })
      r.end()
    })
    expect(trace).toEqual({ status: 501, type: 'application/problem+json', body: JSON.stringify({ type: 'about:blank', title: 'Not implemented', status: 501 }) })
  }
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  try { await check(`http://127.0.0.1:${(server.address() as AddressInfo).port}`) } finally { await new Promise((done) => server.close(done)) }
  const pv = await preview({ root, configFile: false, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs({ api: { bodyLimit: 1000 } })] })
  try { await check(pv.resolvedUrls!.local[0]!.replace(/\/$/, '')) } finally { await pv.close() }
}, 120_000)

// #1821: with every route 'server', the 404 page is one too, so there's no 404.html: an unknown path is the handler's
// to answer, with the site's 404 page, in clarusjs serve and vite preview alike.
test('a server-rendered 404 page answers unknown paths, from serve() and vite preview', async () => {
  // a static [slug] route too, whose entries() reads a CMS there only at build time: an unbuilt slug is the 404 page,
  // without calling entries() again (#1821 review)
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/404.tscl': '<h1>Nothing here</h1>',
    'src/pages/posts/[slug].tscl': '<script lang="ts">\n  const { slug } = defProps<{ slug: string }>()\n</script>\n<h1>Post {{ slug }}</h1>',
    'src/pages/posts/[slug].load.ts': "export function entries() { if (!process.env.CLARUS_TEST_CMS) throw new Error('cms down'); return [{ slug: 'a' }] }\nexport const load = ({ params }: { params: { slug: string } }) => ({ slug: params.slug })\n",
  })
  process.env.CLARUS_TEST_CMS = '1'
  try { await build(root, { routes: { '/*': 'server', '/posts/*': 'static' } }) } finally { delete process.env.CLARUS_TEST_CMS }
  const check = async (origin: string) => {
    const res = await fetch(`${origin}/nowhere`)
    expect(res.status).toBe(404)
    expect(await res.text()).toContain('Nothing here')
    expect((await fetch(`${origin}/nowhere`, { method: 'HEAD' })).status).toBe(404)
    const unbuilt = await fetch(`${origin}/posts/missing`)
    expect(unbuilt.status).toBe(404)
    expect(await unbuilt.text()).toContain('Nothing here')
    expect(await (await fetch(`${origin}/posts/a`)).text()).toContain('Post a')
  }
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  try { await check(`http://127.0.0.1:${(server.address() as AddressInfo).port}`) } finally { await new Promise((done) => server.close(done)) }
  const pv = await preview({ root, configFile: false, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' }, plugins: [clarusjs({ routes: { '/*': 'server', '/posts/*': 'static' } })] })
  try { await check(pv.resolvedUrls!.local[0]!.replace(/\/$/, '')) } finally { await pv.close() }
}, 120_000)

// #869·8: replicas built separately (different mtimes) agree on a file's ETag, and If-None-Match takes a list.
describe('#869: serve() ETags from the content', () => {
  const dist = () => {
    const root = mkdtempSync(resolve(tmpdir(), 'clarusjs-etag-'))
    mkdirSync(resolve(root, 'dist/client'), { recursive: true })
    writeFileSync(resolve(root, 'dist/client/a.txt'), 'same bytes')
    return root
  }
  const start = async (root: string) => {
    const server = await serve({ root, port: 0, host: '127.0.0.1' })
    const { port } = server.address() as AddressInfo
    return { url: (path: string) => `http://127.0.0.1:${port}${path}`, close: () => new Promise<void>((done) => server.close(() => done())) }
  }

  test('two copies of one file with different mtimes get the same ETag', async () => {
    const [a, b] = [dist(), dist()]
    utimesSync(resolve(b, 'dist/client/a.txt'), new Date(1_000_000), new Date(1_000_000))
    const [one, two] = [await start(a), await start(b)]
    const tags = [(await fetch(one.url('/a.txt'))).headers.get('etag'), (await fetch(two.url('/a.txt'))).headers.get('etag')]
    await Promise.all([one.close(), two.close()])
    expect(tags[0]).toMatch(/^W\/".+"$/)
    expect(tags[1]).toBe(tags[0])
  })

  test('If-None-Match: a list holding the tag (weakly compared), or *, gets 304; another tag a 200', async () => {
    const s = await start(dist())
    const etag = (await fetch(s.url('/a.txt'))).headers.get('etag')!
    const status = async (value: string) => (await fetch(s.url('/a.txt'), { headers: { 'if-none-match': value } })).status
    expect(await status(`"x", ${etag} , "y"`)).toBe(304)
    expect(await status(`"x",${etag.slice(2)}`)).toBe(304) // the strong form of a weak tag matches weakly
    expect(await status('*')).toBe(304)
    expect(await status('"x", W/"y"')).toBe(200)
    await s.close()
  })

  test('a changed file gets a new ETag; the hash is kept while size and mtime stay', async () => {
    const root = dist()
    const file = resolve(root, 'dist/client/a.txt')
    const mtime = new Date(2_000_000_000)
    utimesSync(file, mtime, mtime)
    const s = await start(root)
    const etag = async () => (await fetch(s.url('/a.txt'))).headers.get('etag')
    const first = await etag()
    // Same size, same mtime: not hashed again (the memo answers).
    writeFileSync(file, 'SAME BYTES')
    utimesSync(file, mtime, mtime)
    expect(await etag()).toBe(first)
    // Changed: a new mtime, so a new hash.
    utimesSync(file, new Date(mtime.getTime() + 5000), new Date(mtime.getTime() + 5000))
    const second = await etag()
    expect(second).not.toBe(first)
    await s.close()
  })
})

test('#896: serve() gives a request 30 s to arrive whole (Node: 300 s), and returns the server to change it', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>' })
  await build(root, {})
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  try {
    expect(server.requestTimeout).toBe(30_000)
  } finally {
    await new Promise((done) => server.close(done))
  }
  // #1846 review: REQUEST_TIMEOUT (ms, as Node's option) for `clarusjs serve`, where there is no server to change
  vi.stubEnv('REQUEST_TIMEOUT', '120000')
  const longer = await serve({ root, port: 0, host: '127.0.0.1' })
  try {
    expect(longer.requestTimeout).toBe(120_000)
  } finally {
    await new Promise((done) => longer.close(done))
  }
  // blank is not 0 (Number('') is): it stops the start, as any value that isn't a number
  vi.stubEnv('REQUEST_TIMEOUT', ' ')
  await expect(serve({ root, port: 0, host: '127.0.0.1' })).rejects.toThrow('REQUEST_TIMEOUT: a whole number of milliseconds (0: none), not " "')
  vi.stubEnv('REQUEST_TIMEOUT', 'soon')
  await expect(serve({ root, port: 0, host: '127.0.0.1' })).rejects.toThrow('REQUEST_TIMEOUT: a whole number of milliseconds (0: none), not "soon"')
  vi.unstubAllEnvs()
  // #896·14: MAX_CONNECTIONS caps open connections (Node closes the ones past it); none by default
  expect(server.maxConnections ?? Infinity).toBe(Infinity)
  vi.stubEnv('MAX_CONNECTIONS', '500')
  const capped = await serve({ root, port: 0, host: '127.0.0.1' })
  try {
    expect(capped.maxConnections).toBe(500)
  } finally {
    await new Promise((done) => capped.close(done))
  }
  // on real connections: with a cap of 1, a second one open at once is closed by the server, unanswered
  vi.stubEnv('MAX_CONNECTIONS', '1')
  const one = await serve({ root, port: 0, host: '127.0.0.1' })
  const { connect } = await import('node:net')
  const port = (one.address() as { port: number }).port
  // closed or reset (Windows resets it): either way the server didn't take it; an error must not go uncaught
  const open = () => new Promise<import('node:net').Socket>((done) => { const s = connect(port, '127.0.0.1', () => done(s)); s.on('error', () => {}) })
  try {
    const first = await open()
    await new Promise((done) => setTimeout(done, 50))
    const second = await open()
    const closed = new Promise<boolean>((done) => { if (second.destroyed) done(true); second.on('close', () => done(true)); setTimeout(() => done(false), 2000) })
    if (!second.destroyed) second.write('GET / HTTP/1.1\r\nHost: localhost\r\n\r\n')
    expect(await closed).toBe(true)
    let answer = ''
    first.on('data', (d) => { answer += d })
    first.write('GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n')
    await new Promise((done) => first.on('close', done))
    expect(answer).toMatch(/^HTTP\/1\.1 200/)
  } finally {
    one.closeAllConnections()
    await new Promise((done) => one.close(done))
  }
  for (const bad of ['0', '', 'many', '1.5', '9'.repeat(309)]) {
    vi.stubEnv('MAX_CONNECTIONS', bad)
    await expect(serve({ root, port: 0, host: '127.0.0.1' })).rejects.toThrow(`MAX_CONNECTIONS: a whole number of connections, 1 or more, not ${JSON.stringify(bad)}`)
  }
  vi.unstubAllEnvs()
}, 120_000)

test('#1857 review: a rebuild into a kept output folder refreshes the pages\' .html copies, never a public file or one a plugin wrote', async () => {
  const root = site({ 'src/pages/index.tscl': '<h1>Home</h1>', 'src/pages/about.tscl': '<h1>First</h1>', 'src/pages/guide.tscl': '<h1>Guide</h1>', 'public/guide.html': '<p>mine</p>' })
  const again = () => createBuilder({ root, configFile: false, customLogger: quiet, build: { emptyOutDir: false }, plugins: [clarusjs()] }).then((b) => b.buildApp())
  await again()
  writeFileSync(resolve(root, 'src/pages/about.tscl'), '<h1>Second</h1>')
  await again()
  const out = (p: string) => readFileSync(resolve(root, 'dist/client', p), 'utf8')
  expect(out('about.html')).toBe(out('about/index.html'))
  expect(out('about.html')).toContain('Second')
  expect(out('guide.html')).toBe('<p>mine</p>')
}, 120_000)

test('stop() (clarusjs serve on SIGTERM): closes the server, then waits for the waitUntil() work still going (#2162)', async () => {
  const root = site({
    'src/pages/index.tscl': '<h1>Home</h1>',
    'src/pages/api/later.ts': "import { waitUntil } from 'clarusjs/server'\nexport function GET() { waitUntil(new Promise((done) => { globalThis.__clRelease = done })); return new Response('sent') }",
  })
  await build(root, {})
  const server = await serve({ root, port: 0, host: '127.0.0.1' })
  const { port } = server.address() as AddressInfo
  expect(await (await fetch(`http://127.0.0.1:${port}/api/later`)).text()).toBe('sent')
  let stopped = false
  const stopping = stop(server).then(() => { stopped = true })
  await new Promise((next) => setTimeout(next, 50))
  expect(stopped).toBe(false) // the work holds it
  ;(globalThis as { __clRelease?: () => void }).__clRelease!()
  await stopping
  expect(stopped).toBe(true)
  expect(server.listening).toBe(false)
}, 120_000)
