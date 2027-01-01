// #2151: clarusjs serve compresses what the client accepts (br, else gzip) for text of 1 KB or more: a server route's
// answer, and a file with no precompressed copy. A complete answer has a Content-Length; a stream stays a stream
// (flushed chunk by chunk), an event stream and a no-transform answer aren't compressed; compress: false turns it off.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { get } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { createBuilder } from 'vite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createServer } from 'node:http'
import { createMiddleware, serve } from '../../src/node/serve.ts'
import clarusjs from '../../src/vite/plugin.ts'

const long = 'clarusjs renders HTML on the server. '.repeat(80) // about 3 KB
const pages = {
  'src/pages/time.tscl': `<h1>Rendered per request</h1>\n<p>${long}</p>`,
  'src/pages/api/small.ts': "export function GET() { return Response.json({ pong: true }) }",
  'src/pages/api/stream.ts': `export function GET() {
  const enc = new TextEncoder()
  return new Response(new ReadableStream({ async start(c) { c.enqueue(enc.encode(${JSON.stringify(long)})); await new Promise((r) => setTimeout(r, 50)); c.enqueue(enc.encode('<p>end</p>')); c.close() } }), { headers: { 'content-type': 'text/html; charset=utf-8' } })
}`,
  // a length of its own, then a stream: compressed, the length can't stand (review)
  'src/pages/api/sized.ts': `export function GET() {
  const enc = new TextEncoder()
  return new Response(new ReadableStream({ async start(c) { c.enqueue(enc.encode(${JSON.stringify(long)})); await new Promise((r) => setTimeout(r, 50)); c.enqueue(enc.encode('<p>end</p>')); c.close() } }), { headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': String(${JSON.stringify(long)}.length + 10) } })
}`,
  // 1.25 MB there at once: past what's read ahead (review), so it streams rather than being held whole
  'src/pages/api/big.ts': `export function GET() {
  const chunk = new TextEncoder().encode('x'.repeat(32 * 1024))
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < 40; i++) c.enqueue(chunk); c.close() } }), { headers: { 'content-type': 'text/plain' } })
}`,
  // past the read-ahead, then failing once the client has gone (review): the process keeps running
  'src/pages/api/fails.ts': `export function GET() {
  const chunk = new TextEncoder().encode('x'.repeat(32 * 1024))
  return new Response(new ReadableStream({ start(c) { for (let i = 0; i < 40; i++) c.enqueue(chunk); setTimeout(() => c.error(new Error('gone')), 30) } }), { headers: { 'content-type': 'text/plain' } })
}`,
  'src/pages/api/events.ts': `export function GET() {
  return new Response(${JSON.stringify(long)}, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform' } })
}`,
  'src/pages/index.tscl': '<h1>Home</h1>\n<script>let n = state(0)</script>\n<button (click)="n++">{{ n }}</button>',
}

function site() {
  const root = mkdtempSync(resolve(tmpdir(), 'clarus-compress-'))
  for (const [path, text] of Object.entries(pages)) { mkdirSync(resolve(root, path, '..'), { recursive: true }); writeFileSync(resolve(root, path), text) }
  mkdirSync(resolve(root, 'node_modules'))
  symlinkSync(resolve(import.meta.dirname, '../..'), resolve(root, 'node_modules/clarusjs'), 'junction')
  return root
}
const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }

// The raw answer: headers and the bytes as sent (fetch would decode them)
const raw = (url: string, encoding?: string) => new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((done, fail) => {
  get(url, { headers: encoding === undefined ? {} : { 'accept-encoding': encoding } }, (res) => {
    const chunks: Buffer[] = []
    res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks) })).on('error', fail)
  }).on('error', fail)
})

describe('#2151: serve() compresses', () => {
  let root: string
  let url: (path: string) => string
  const closers: (() => Promise<void>)[] = []
  let off: (path: string) => string
  beforeAll(async () => {
    root = site()
    await (await createBuilder({ root, configFile: false, customLogger: quiet, plugins: [clarusjs({ routes: { '/time': 'server' } })] })).buildApp()
    for (const compress of [undefined, false]) {
      const server = await serve({ root, port: 0, host: '127.0.0.1', ...(compress === false ? { compress } : {}) })
      const { port } = server.address() as AddressInfo
      const at = (path: string) => `http://127.0.0.1:${port}${path}`
      if (compress === false) off = at
      else url = at
      closers.push(() => new Promise((done) => server.close(() => done())))
    }
  }, 120_000)
  afterAll(async () => { for (const close of closers) await close() })

  test('a server route\'s answer: br, else gzip, with Vary and its Content-Length; none asked, none sent', async () => {
    const br = await raw(url('/time'), 'gzip, deflate, br')
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers.vary).toMatch(/Accept-Encoding/i)
    expect(Number(br.headers['content-length'])).toBe(br.body.length)
    const html = brotliDecompressSync(br.body).toString()
    expect(html).toContain(long)
    const gz = await raw(url('/time'), 'gzip')
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(gunzipSync(gz.body).toString()).toBe(html)
    const plain = await raw(url('/time'))
    expect(plain.headers['content-encoding']).toBe(undefined)
    expect(Number(plain.headers['content-length'])).toBe(plain.body.length)
    expect(plain.body.toString()).toBe(html)
  })

  test('a small answer isn\'t compressed, and has its Content-Length', async () => {
    const small = await raw(url('/api/small'), 'br')
    expect(small.headers['content-encoding']).toBe(undefined)
    expect(Number(small.headers['content-length'])).toBe(small.body.length)
    expect(JSON.parse(small.body.toString())).toEqual({ pong: true })
  })

  test('a stream stays one (no Content-Length), compressed; an event stream (no-transform) isn\'t compressed', async () => {
    const stream = await raw(url('/api/stream'), 'br')
    expect(stream.headers['content-encoding']).toBe('br')
    expect(stream.headers['content-length']).toBe(undefined)
    expect(brotliDecompressSync(stream.body).toString()).toBe(`${long}<p>end</p>`)
    const events = await raw(url('/api/events'), 'br')
    expect(events.headers['content-encoding']).toBe(undefined)
    expect(events.body.toString()).toBe(long)
  })

  test('a file with no precompressed copy: compressed, with its length, and revalidated as before', async () => {
    const asset = readdirSync(resolve(root, 'dist/client/assets')).find((f) => f.endsWith('.js') && readFileSync(resolve(root, 'dist/client/assets', f)).length >= 1024)!
    const res = await raw(url(`/assets/${asset}`), 'br')
    expect(res.headers['content-encoding']).toBe('br')
    expect(res.headers.vary).toMatch(/Accept-Encoding/i)
    expect(Number(res.headers['content-length'])).toBe(res.body.length)
    expect(brotliDecompressSync(res.body).toString()).toBe(readFileSync(resolve(root, 'dist/client/assets', asset), 'utf8'))
    const again = await new Promise<number>((done) => get(url(`/assets/${asset}`), { headers: { 'accept-encoding': 'br', 'if-none-match': String(res.headers.etag) } }, (r) => { r.resume(); done(r.statusCode!) }))
    expect(again).toBe(304)
  })

  test('review: a stream\'s own Content-Length isn\'t sent with its compressed bytes', async () => {
    const res = await raw(url('/api/sized'), 'br')
    expect(res.headers['content-encoding']).toBe('br')
    expect(res.headers['content-length']).toBe(undefined)
    expect(brotliDecompressSync(res.body).toString()).toBe(`${long}<p>end</p>`)
  })

  test('review: a body past 1 MB isn\'t held whole to measure it: it streams', async () => {
    const res = await raw(url('/api/big'))
    expect(res.headers['content-length']).toBe(undefined)
    expect(res.body.length).toBe(40 * 32 * 1024)
  })

  test('review: a body past the read-ahead that fails, the client gone or paused, is no unhandled rejection', async () => {
    const unhandled: unknown[] = []
    const seen = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', seen)
    try {
      // gone, and paused (not reading: the server stops pulling the body, a read still pending)
      await new Promise<void>((done) => get(url('/api/fails'), (res) => { res.destroy(); done() }))
      let paused: import('node:http').IncomingMessage | undefined
      await new Promise<void>((done) => get(url('/api/fails'), (res) => { paused = res.pause(); done() }))
      await new Promise((r) => setTimeout(r, 300))
      paused?.destroy()
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', seen)
    }
  })

  test('review: a Vary an earlier middleware set is kept, Accept-Encoding added (a route and a file)', async () => {
    const site = await createMiddleware(root)
    const server = createServer((req, res) => { res.setHeader('vary', 'Origin'); void site(req, res, () => res.writeHead(404).end()) })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    try {
      const at = (path: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`
      const asset = readdirSync(resolve(root, 'dist/client/assets')).find((f) => f.endsWith('.js') && readFileSync(resolve(root, 'dist/client/assets', f)).length >= 1024)!
      for (const path of ['/time', `/assets/${asset}`]) {
        const vary = String((await raw(at(path), 'br')).headers.vary).split(',').map((v) => v.trim().toLowerCase())
        expect(vary, path).toEqual(expect.arrayContaining(['origin', 'accept-encoding']))
      }
    } finally {
      await new Promise((done) => server.close(done))
    }
  })

  test('compress: false sends everything as it is', async () => {
    const page = await raw(off('/time'), 'br')
    expect(page.headers['content-encoding']).toBe(undefined)
    expect(page.body.toString()).toContain(long)
  })
})
