// #2118: WebSockets beside the site. The handler is fetch(Request) → Response, so each host takes the upgrade itself:
// an echo on /ws, a foreign page's Origin refused (a socket isn't covered by CORS), any other path's upgrade refused,
// and the site still answered on the same server. In dev and preview, a Vite plugin does the same and leaves Vite's
// HMR socket be.
import { connect, type AddressInfo } from 'node:net'
import { createServer, preview, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import WebSocket from 'ws'
import type { Running } from '../hosts/listen.ts'
import { has, node, root, script } from './start.ts'

let hmrToken = '' // Vite's HMR socket asks for its token (the page's /@vite/client has it)
const dev = async (): Promise<Running> => {
  const server: ViteDevServer = await createServer({ root, logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } })
  await server.listen()
  hmrToken = server.config.webSocketToken
  return { url: `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`, close: () => server.close() }
}

const previewed = async (): Promise<Running> => {
  const server = await preview({ root, logLevel: 'silent', preview: { port: 0, host: '127.0.0.1' } })
  return { url: `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`, close: () => server.close() }
}

const hosts: [string, () => Promise<Running>, boolean?][] = [
  ['express', node('express')],
  ['bun', script('bun', ['hosts/bun.ts']), !has('bun')],
  ['deno', script('deno', ['run', '--allow-net', '--allow-read', '--allow-env', 'hosts/deno.ts']), !has('deno')],
  ['vite dev', dev],
  ['vite preview', previewed],
]

/** Opens a socket: the open socket, or the status the upgrade was refused with (0: no answer). */
const open = (url: string, options: { origin?: string; protocol?: string } = {}) => new Promise<WebSocket | number>((done) => {
  const ws = new WebSocket(url, options.protocol ?? [], { headers: options.origin ? { origin: options.origin } : {} })
  ws.once('open', () => done(ws))
  ws.once('unexpected-response', (_request, response) => { done(response.statusCode ?? 0); ws.terminate() })
  ws.once('error', () => done(0))
})
const next = (ws: WebSocket) => new Promise<string>((done) => ws.once('message', (data) => done(String(data))))

describe.each(hosts)('%s', (name, start, skip) => {
  let host: Running
  const sockets: WebSocket[] = []
  beforeAll(async () => { if (!skip) host = await start() }, 60_000)
  afterAll(async () => { for (const ws of sockets) ws.terminate(); await host?.close() })
  const ws = () => host.url.replace(/^http/, 'ws')

  test.skipIf(skip)('a socket on /ws echoes what it gets, from a page of the site\'s own origin', async () => {
    const socket = await open(`${ws()}/ws`, { origin: host.url })
    expect(socket).toBeInstanceOf(WebSocket)
    sockets.push(socket as WebSocket)
    const answer = next(socket as WebSocket)
    ;(socket as WebSocket).send('hello')
    expect(await answer).toBe('echo: hello')
  })

  test.skipIf(skip)('an upgrade from another origin is refused', async () => {
    expect(await open(`${ws()}/ws`, { origin: 'https://evil.example' })).toBe(403)
  })

  // vite dev leaves them to Vite's HMR socket; vite preview has no other listener unless it proxies (#2119 review)
  test.skipIf(skip || name === 'vite dev')('an upgrade on any other path is refused', async () => {
    expect(await open(`${ws()}/other`, { origin: host.url })).toBeGreaterThanOrEqual(400)
  })

  // #2118 review: what a client sends can't take the server down
  test.skipIf(skip)('a malformed frame closes that socket only', async () => {
    const socket = (await open(`${ws()}/ws`, { origin: host.url })) as WebSocket
    const closed = new Promise((done) => socket.once('close', done))
    // RSV1 set with no extension agreed: a protocol error at the server
    ;(socket as unknown as { _socket: { write(b: Buffer): void } })._socket.write(Buffer.from([0xc1, 0x80, 0, 0, 0, 0]))
    await closed
    expect((await fetch(host.url + '/')).status).toBe(200)
  })

  test.skipIf(skip)('an upgrade on a path that isn\'t a URL path is refused, and the server stays up', async () => {
    const { port } = new URL(host.url)
    let timedOut = false
    const answer = await new Promise<string>((done) => {
      const raw = connect(Number(port), '127.0.0.1', () => raw.write('GET // HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'))
      let got = ''
      // an answer's status line is enough: a host may keep the connection alive after it
      raw.on('data', (d) => { got += d; if (got.includes('\r\n')) { done(got); raw.destroy() } })
      raw.on('close', () => done(got))
      raw.on('error', () => done(got))
      // hang-sized: a host that refuses answers at once; one left open is the failure this tells apart (#2119 review)
      raw.setTimeout(10_000, () => { timedOut = true; raw.destroy() })
    })
    expect(answer).not.toMatch(/^HTTP\/1\.1 101/)
    // vite dev leaves the path to Vite's own listener, which may keep it open; every other host refuses it
    if (name !== 'vite dev') expect(timedOut).toBe(false)
    expect((await fetch(host.url + '/')).status).toBe(200)
  }, 20_000)

  test.skipIf(skip)('the site is still answered on the same server', async () => {
    expect(await (await fetch(host.url + '/')).text()).toContain('Served by the host</h1>')
  })

  test.skipIf(skip)('the page that opens the socket ships as an island', async () => {
    expect(await (await fetch(host.url + '/socket')).text()).toContain('<cl-island')
  })

  test.skipIf(skip || name !== 'vite dev')('Vite\'s HMR socket still connects', async () => {
    // Vite says connected as it opens: listened for from the start
    const hmr = new WebSocket(`${ws()}/?token=${hmrToken}`, 'vite-hmr', { headers: { origin: host.url } })
    sockets.push(hmr)
    expect(JSON.parse(await next(hmr)).type).toBe('connected')
  })
})

// #2119 review: under a base, the page opens withBase('/ws'), /docs/ws, and the socket is taken there
describe('under a base', () => {
  let server: ViteDevServer | undefined
  afterAll(async () => { await server?.close() })
  test('vite dev takes the socket at the base\'s /ws', async () => {
    server = await createServer({ root, base: '/docs/', logLevel: 'silent', server: { port: 0, host: '127.0.0.1' } })
    await server.listen()
    const url = `ws://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
    const origin = url.replace(/^ws/, 'http')
    const socket = await open(`${url}/docs/ws`, { origin })
    expect(socket).toBeInstanceOf(WebSocket)
    const answer = next(socket as WebSocket)
    ;(socket as WebSocket).send('hi')
    expect(await answer).toBe('echo: hi')
    ;(socket as WebSocket).terminate()
  }, 30_000)
})

// #2162: the socket's door is the site's own endpoint at its path, asked with the upgrade request before the socket is
// taken: the visitor's cookie lets them in, and the site refuses an upgrade from another site as it refuses a write.
describe('express, a socket the site lets in', () => {
  let host: Running
  beforeAll(async () => { host = await (await import('../hosts/express.ts')).startGated(root) }, 60_000)
  afterAll(async () => { await host?.close() })
  const at = () => `${host.url.replace(/^http/, 'ws')}/chat`
  const openWith = (headers: Record<string, string>) => new Promise<WebSocket | number>((done) => {
    const ws = new WebSocket(at(), [], { headers })
    ws.once('open', () => done(ws))
    ws.once('unexpected-response', (_request, response) => { done(response.statusCode ?? 0); ws.terminate() })
    ws.once('error', () => done(0))
  })

  test('the visitor the site names is let in and greeted', async () => {
    const ws = new WebSocket(at(), [], { headers: { origin: host.url, cookie: 'visitor=ada' } })
    const greeting = next(ws)
    await new Promise((open) => ws.once('open', open))
    expect(await greeting).toBe('welcome, ada')
    ws.terminate()
  })

  test('without the cookie, the site\'s 401 refuses it', async () => {
    expect(await openWith({ origin: host.url })).toBe(401)
  })

  test('with the cookie, from another site: refused', async () => {
    expect(await openWith({ origin: 'https://evil.example', cookie: 'visitor=ada' })).toBe(403)
  })

  // No Origin passes the listener's own check (a client that isn't a browser); the site's refuses cookies sent without one
  test('with the cookie and nothing to say where it came from: the site refuses it', async () => {
    expect(await openWith({ cookie: 'visitor=ada' })).toBe(403)
  })

  // Behind a TLS proxy the upgrade arrives as plain HTTP: ORIGIN, the public address, is what the site compares with
  test('behind a TLS proxy, with ORIGIN set: an upgrade from the public address is let in', async () => {
    process.env.ORIGIN = 'https://app.example'
    try {
      const ws = await openWith({ host: 'app.example', origin: 'https://app.example', cookie: 'visitor=ada' })
      expect(ws).not.toBeTypeOf('number')
      ;(ws as WebSocket).terminate()
    } finally { delete process.env.ORIGIN }
  })

  // Asking the site builds a Request from the upgrade: one fetch can't carry is refused, and the server stays up
  test.each([
    ['a TRACE upgrade', 'TRACE /chat HTTP/1.1\r\nHost: 127.0.0.1\r\n'],
    ['a Host that is no host', 'GET /chat HTTP/1.1\r\nHost: a:99999\r\n'],
  ])('%s is refused, and the server stays up', async (_name, start) => {
    const { port } = new URL(host.url)
    const answer = await new Promise<string>((done) => {
      const raw = connect(Number(port), '127.0.0.1', () => raw.write(`${start}Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`))
      let got = ''
      raw.on('data', (d) => { got += d; if (got.includes('\r\n')) { done(got); raw.destroy() } })
      raw.on('close', () => done(got))
      raw.on('error', () => done(got))
    })
    expect(answer).not.toMatch(/^HTTP\/1\.1 101/)
    expect((await fetch(host.url + '/')).status).toBe(200)
  })

  test('a plain GET of the door is no socket: 426', async () => {
    expect((await fetch(host.url + '/chat')).status).toBe(426)
  })
})
