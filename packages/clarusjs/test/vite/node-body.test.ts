// #95: a POST through dev or preview carries its body to the handler (Node request → fetch Request).
import { Readable } from 'node:stream'
import type { IncomingMessage } from 'node:http'
import { expect, test } from 'vitest'
import { bodyLimit, bodyTooLarge, toRequest } from '../../src/vite/node.ts'

const incoming = (method: string, body?: string) =>
  Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(body)]), { method, url: '/api/x?a=1', headers: { host: 'localhost:5173', 'content-type': 'application/json' } }) as unknown as IncomingMessage

test('a POST body reaches the Request', async () => {
  const request = toRequest(incoming('POST', '{"rename":3}'))
  expect(request.method).toBe('POST')
  expect(request.url).toBe('http://localhost:5173/api/x?a=1')
  expect(await request.json()).toEqual({ rename: 3 })
})

test('GET and HEAD have no body', async () => {
  expect(toRequest(incoming('GET')).body).toBeNull()
  expect(toRequest(incoming('HEAD')).body).toBeNull()
})

const get = (url: string, host?: string) => Object.assign(Readable.from([]), { method: 'GET', url, headers: host === undefined ? {} : { host } }) as unknown as IncomingMessage

test('a Host header is a host and port only: anything else is not part of the URL', () => {
  expect(toRequest(get('/pub', 'site.test/admin?')).url).toBe('http://localhost/pub')
  expect(toRequest(get('/pub', 'user@site.test')).url).toBe('http://localhost/pub')
  expect(toRequest(get('/pub', 'site.test:8080')).url).toBe('http://site.test:8080/pub')
  expect(toRequest(get('/pub', '[::1]:3000')).url).toBe('http://[::1]:3000/pub')
  expect(toRequest(get('/pub')).url).toBe('http://localhost/pub')
})

test('an absolute request target keeps its path only, and // stays a path', () => {
  expect(toRequest(get('http://elsewhere.example/x?y=1', 'site.test')).url).toBe('http://site.test/x?y=1')
  expect(new URL(toRequest(get('//elsewhere.example/x', 'site.test')).url).host).toBe('site.test')
})

test('a trusted origin, when given, is the URL\'s origin whatever the Host header says', () => {
  expect(toRequest(get('/api/x?a=1', 'elsewhere.example'), { origin: 'https://site.example' }).url).toBe('https://site.example/api/x?a=1')
})

// Request bodies are bounded (1 MB unless set): a declared length over it is refused; a streamed one is cut off.
const post = (chunks: Buffer[], length?: number) =>
  Object.assign(Readable.from(chunks), { method: 'POST', url: '/api/up', headers: { host: 'localhost', ...(length === undefined ? {} : { 'content-length': String(length) }) } }) as unknown as IncomingMessage

test('a Content-Length over the limit is too large; at or under it is not', () => {
  expect(bodyTooLarge(post([], 1024 * 1024 + 1))).toBe(true)
  expect(bodyTooLarge(post([], 1024 * 1024))).toBe(false)
  expect(bodyTooLarge(post([], 11), 10)).toBe(true)
  expect(bodyTooLarge(post([]))).toBe(false)
})

test('BODY_LIMIT: unset or empty is 1 MB, a positive whole number of bytes is the limit, anything else is refused', () => {
  expect(bodyLimit(undefined)).toBe(1024 * 1024)
  expect(bodyLimit('')).toBe(1024 * 1024)
  expect(bodyLimit('10485760')).toBe(10485760)
  expect(bodyLimit(' 100 ')).toBe(100)
  for (const bad of ['0', 'abc', '-5', '1.5', '1.5MB', '1e3', '0x10']) {
    expect(() => bodyLimit(bad)).toThrow(`BODY_LIMIT must be a positive whole number of bytes, got "${bad}"`)
  }
})

test('a body streamed past the limit fails to read instead of filling memory', async () => {
  const chunks = Array.from({ length: 5 }, () => Buffer.alloc(4))
  await expect(toRequest(post(chunks), { limit: 10 }).arrayBuffer()).rejects.toThrow()
  expect((await toRequest(post(chunks), { limit: 20 }).arrayBuffer()).byteLength).toBe(20)
})

test('request.signal aborts when the client goes away before the answer, and not after a full answer', async () => {
  const { createServer, request: send } = await import('node:http')
  const seen: string[] = []
  const server = createServer((req, res) => {
    const request = toRequest(req, { res })
    request.signal.addEventListener('abort', () => seen.push(req.url!))
    if (req.url === '/slow') return // never answers: the client gives up
    res.end('ok')
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as import('node:net').AddressInfo
  try {
    await new Promise<void>((done) => send({ port, host: '127.0.0.1', path: '/fast' }, (res) => res.resume().on('end', done)).end())
    const slow = send({ port, host: '127.0.0.1', path: '/slow' }).on('error', () => {})
    slow.end()
    await new Promise((done) => setTimeout(done, 100))
    slow.destroy()
    await expect.poll(() => seen).toEqual(['/slow'])
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
})

test("request.signal aborts behind a middleware that holds res.on listeners until the answer starts (vite preview's compression)", async () => {
  const { createServer, request: send } = await import('node:http')
  const seen: string[] = []
  const server = createServer((req, res) => {
    // As @polka/compression does: listeners added before the answer starts wait for it, so 'close' never reaches them.
    const held: [string, (...a: unknown[]) => void][] = []
    res.on = function (this: typeof res, type: string, listener: (...a: unknown[]) => void) {
      held.push([type, listener])
      return this
    } as typeof res.on
    const request = toRequest(req, { res })
    request.signal.addEventListener('abort', () => seen.push(req.url!))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as import('node:net').AddressInfo
  try {
    const slow = send({ port, host: '127.0.0.1', path: '/slow' }).on('error', () => {})
    slow.end()
    await new Promise((done) => setTimeout(done, 100))
    slow.destroy()
    await expect.poll(() => seen).toEqual(['/slow'])
  } finally {
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
})

test('#1619: bodyLimit(env, option): BODY_LIMIT wins, then the api.bodyLimit option, then 1 MB', () => {
  expect(bodyLimit(undefined, 5000)).toBe(5000)
  expect(bodyLimit('7000', 5000)).toBe(7000)
  expect(bodyLimit(undefined, undefined)).toBe(1024 * 1024)
  expect(() => bodyLimit(undefined, 0)).toThrow('api.bodyLimit must be a positive whole number of bytes, got 0')
})

test('#1609: a route\'s limit is looked up on the URL toRequest() builds: //x after the origin stays a path', async () => {
  const { createHandler } = await import('../../src/server/handler.ts')
  const { requestUrl } = await import('../../src/vite/node.ts')
  const echo = async ({ request }: { request: Request }) => new Response(String((await request.arrayBuffer()).byteLength))
  const app = createHandler({}, { endpoints: {
    '/src/pages/api/upload.ts': async () => ({ POST: echo, config: { bodyLimit: 5000 } }),
  } } as never)
  const req = (url: string) => ({ url, method: 'POST', headers: { host: 'x.test' } }) as never
  expect(await app.routeBodyLimit(requestUrl(req('/api/upload')), 'POST')).toBe(5000)
  expect(new URL(requestUrl(req('//evil/api/upload'))).pathname).toBe('//evil/api/upload')
  expect(await app.routeBodyLimit(requestUrl(req('//evil/api/upload')), 'POST')).toBeUndefined()
})

test('#875·4: a response body that fails mid-stream is logged with the request; a client that goes away is not', async () => {
  const { vi } = await import('vitest')
  const { createServer, request: send } = await import('node:http')
  const { sendResponse } = await import('../../src/vite/node.ts')
  const errors: string[] = []
  const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(' ')))
  let stopped = false
  const server = createServer((req, res) => {
    const body = new ReadableStream<string>({
      async pull(c) {
        if (req.url === '/gone') { await new Promise((r) => setTimeout(r, 20)); return void (stopped || c.enqueue('tick\n')) }
        c.enqueue('one\n')
        await new Promise((r) => setTimeout(r, 20))
        // #875·4 review: a source's own error with a code a closed connection also has is still the source's
        c.error(req.url === '/reset' ? Object.assign(new Error('UPSTREAM_RESET'), { code: 'ECONNRESET' }) : new Error('UPSTREAM_MODEL_FAILED'))
      },
      cancel() { stopped = true },
    }).pipeThrough(new TextEncoderStream())
    void sendResponse(res, new Response(body))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as import('node:net').AddressInfo
  try {
    await new Promise<void>((done) => send({ port, host: '127.0.0.1', path: '/fails?token=s3cret', method: 'POST' }, (res) => res.resume().on('error', () => done()).on('close', done)).on('error', () => done()).end())
    await expect.poll(() => errors.join('\n')).toMatch(/\[clarusjs\] POST \/fails: the response body failed after it started: Error: UPSTREAM_MODEL_FAILED/)
    expect(errors.join('\n')).not.toContain('s3cret')
    await new Promise<void>((done) => send({ port, host: '127.0.0.1', path: '/reset' }, (res) => res.resume().on('error', () => done()).on('close', done)).on('error', () => done()).end())
    await expect.poll(() => errors.join('\n')).toMatch(/GET \/reset: the response body failed after it started: Error: UPSTREAM_RESET/)
    const gone = send({ port, host: '127.0.0.1', path: '/gone' }, (res) => res.once('data', () => gone.destroy())).on('error', () => {})
    gone.end()
    await expect.poll(() => stopped).toBe(true)
    await new Promise((r) => setTimeout(r, 50))
    expect(errors.filter((e) => e.includes('/gone'))).toEqual([])
  } finally {
    spy.mockRestore()
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
})

test('a client that goes away before the body starts is not logged, and the body is cancelled', async () => {
  const { vi } = await import('vitest')
  const { createServer, request: send } = await import('node:http')
  const { sendResponse } = await import('../../src/vite/node.ts')
  const errors: string[] = []
  const spy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args.map(String).join(' ')))
  let cancelled = false
  const server = createServer((req, res) => {
    // A slow load(): the response is ready only after the client has closed the connection.
    req.socket.once('close', () => setTimeout(() => {
      const body = new ReadableStream<Uint8Array>({ pull(c) { c.enqueue(new TextEncoder().encode('late\n')) }, cancel() { cancelled = true } })
      void sendResponse(res, new Response(body))
    }, 20))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as import('node:net').AddressInfo
  try {
    const early = send({ port, host: '127.0.0.1', path: '/early' }).on('error', () => {})
    early.end()
    setTimeout(() => early.destroy(), 20)
    await expect.poll(() => cancelled).toBe(true)
    await new Promise((r) => setTimeout(r, 50))
    expect(errors.filter((e) => e.includes('/early'))).toEqual([])
  } finally {
    spy.mockRestore()
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  }
})
