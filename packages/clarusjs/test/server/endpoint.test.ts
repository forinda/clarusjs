// #1593: defineHandler(schemas, handler) validates and parses params, query and body with Standard Schemas before the
// handler runs, answers 400 (or 413) as problem details, and sends returned data as JSON.
import { expect, test, vi } from 'vitest'
import { z } from 'zod'
import { Readable } from 'node:stream'
import { createHandler, defineHandler, endpointSchemas } from '../../src/server/handler.ts'
import { toRequest } from '../../src/vite/node.ts'

const seen: unknown[] = []
const user = defineHandler({
  params: z.object({ id: z.coerce.number() }),
  query: z.object({ notify: z.stringbool().optional(), tag: z.array(z.string()).optional() }),
  body: z.object({ name: z.string() }),
}, ({ params, query, body }) => { seen.push({ params, query, body }); return { ok: true } })

const small = defineHandler({ body: z.object({ a: z.string() }), bodyLimit: 10 }, () => ({ ok: true }))
const form = defineHandler({ body: z.object({ a: z.union([z.string(), z.array(z.string())]), b: z.string().optional(), f: z.instanceof(File).optional() }) }, ({ body }) => { seen.push(body); return { ok: true } })

const h = createHandler(
  { '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }) },
  {
    endpoints: {
      '/src/pages/api/users/[id].ts': async () => ({ PATCH: user, GET: defineHandler({ body: z.undefined().optional() }, ({ body }) => ({ body: body ?? null })) }),
      '/src/pages/api/small.ts': async () => ({ POST: small }),
      '/src/pages/api/form.ts': async () => ({ POST: form }),
      '/src/pages/api/raw.ts': async () => ({ POST: defineHandler(async ({ request }) => ({ text: await request.text() })) }),
      '/src/pages/api/async.ts': async () => ({ POST: defineHandler({ body: { '~standard': { version: 1, vendor: 't', validate: async (v: unknown) => ({ value: { got: v } }) } } }, ({ body }) => body) }),
      '/src/pages/api/throws.ts': async () => ({ POST: defineHandler({ body: { '~standard': { version: 1, vendor: 't', validate: () => { throw new Error('schema broke') } } } }, () => ({})) }),
      '/src/pages/api/echo.ts': async () => ({ GET: defineHandler(({ query }) => new Response(JSON.stringify(query))) }),
      '/src/pages/api/nested.ts': async () => ({ POST: defineHandler({ body: { '~standard': { version: 1, vendor: 't', validate: (v: unknown) => ({ value: v }) } } }, ({ body }) => ({ body, proto: Object.getPrototypeOf(body) === null, polluted: ({} as Record<string, unknown>).x ?? null })) }),
      '/src/pages/api/response.ts': async () => ({ GET: defineHandler(() => new Response('as is', { status: 202 })) }),
    },
    site: { url: 'https://x.test' },
  },
)
const call = (path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, init))
const json = (body: unknown, method = 'PATCH'): RequestInit => ({ method, headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body: JSON.stringify(body) })

test('params, query and body arrive parsed; returned data is sent as JSON', async () => {
  seen.length = 0
  const r = await call('/api/users/7?notify=true&tag=a&tag=b', json({ name: 'Ada' }))
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ ok: true })
  expect(seen).toEqual([{ params: { id: 7 }, query: { notify: true, tag: ['a', 'b'] }, body: { name: 'Ada' } }])
})

test('the first failing part answers 400 as problem details', async () => {
  const r = await call('/api/users/x', json({ name: 1 }))
  expect(r.status).toBe(400)
  expect(r.headers.get('content-type')).toBe('application/problem+json')
  expect(await r.json()).toEqual({ type: 'about:blank', title: 'Invalid request', status: 400, part: 'params', issues: [{ message: expect.any(String), path: ['id'] }] })
  const b = await (await call('/api/users/7', json({ name: 1 }))).json()
  expect(b).toMatchObject({ part: 'body', issues: [{ path: ['name'] }] })
})

test('a body that is not JSON is a 400 for the body, not a 500', async () => {
  const r = await call('/api/users/7', { method: 'PATCH', headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body: '{nope' })
  expect(r.status).toBe(400)
  expect(await r.json()).toMatchObject({ part: 'body', issues: [{ message: 'Invalid JSON', path: [] }] })
})

test('form data: repeated keys are arrays, files are Files', async () => {
  seen.length = 0
  const r = await call('/api/form', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://x.test' }, body: 'a=1&a=2&b=x' })
  expect(r.status).toBe(200)
  const fd = new FormData()
  fd.append('a', 'one')
  fd.append('f', new File(['hi'], 'hi.txt'))
  expect((await call('/api/form', { method: 'POST', headers: { origin: 'https://x.test' }, body: fd })).status).toBe(200)
  expect(seen[0]).toEqual({ a: ['1', '2'], b: 'x' })
  expect((seen[1] as { f: File }).f).toBeInstanceOf(File)
  expect((seen[1] as { a: string }).a).toBe('one')
})

test('no body is read on GET, nor without a body schema', async () => {
  expect(await (await call('/api/users/7')).json()).toEqual({ body: null })
  expect(await (await call('/api/raw', { method: 'POST', headers: { origin: 'https://x.test' }, body: 'plain' })).json()).toEqual({ text: 'plain' })
})

test('a body over the limit is a 413, with or without Content-Length', async () => {
  const big = JSON.stringify({ a: 'x'.repeat(20) })
  const r = await call('/api/small', json({ a: 'x'.repeat(20) }, 'POST'))
  expect(r.status).toBe(413)
  expect(await r.json()).toMatchObject({ title: 'Payload too large', status: 413 })
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close() } })
  const s = await call('/api/small', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body: stream, duplex: 'half' } as RequestInit)
  expect(s.status).toBe(413)
})

test('an async schema is awaited; a schema that throws is a 500', async () => {
  expect(await (await call('/api/async', json(1, 'POST'))).json()).toEqual({ got: 1 })
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  expect((await call('/api/throws', json(1, 'POST'))).status).toBe(500)
  errors.mockRestore()
})

test('a returned Response is sent as is; the schemas are readable from the handler', async () => {
  const r = await call('/api/response')
  expect(r.status).toBe(202)
  expect(await r.text()).toBe('as is')
  expect(endpointSchemas(small)).toMatchObject({ bodyLimit: 10 })
  expect(endpointSchemas(() => new Response())).toBeUndefined()
})

test('review: query keys named like Object members are plain keys, not inherited ones', async () => {
  const r = await call('/api/echo?constructor=x&toString=y&__proto__=z')
  expect(await r.text()).toBe('{"constructor":"x","toString":"y","__proto__":"z"}')
})

test('review: a malformed form body is a 400 for the body, not a 500', async () => {
  const r = await call('/api/form', { method: 'POST', headers: { 'content-type': 'multipart/form-data', origin: 'https://x.test' }, body: 'garbage' })
  expect(r.status).toBe(400)
  expect(await r.json()).toMatchObject({ part: 'body', issues: [{ message: 'Invalid form data', path: [] }] })
})

test('#1597 review: many repeated query keys parse in linear time', async () => {
  const at = performance.now()
  const r = await call('/api/echo?' + 'a=v&'.repeat(30_000))
  expect(r.status).toBe(200)
  expect(performance.now() - at).toBeLessThan(1000) // copying the array per key took seconds
})

test('#1597 review: a body the Node adapter stops at its own limit answers 413; another read error stays an error', async () => {
  // Chunk by chunk, as a request arrives (an array all at once trips Node 22's toWeb after the stream has errored).
  async function* chunks() { for (const c of ['{"a":"', 'x'.repeat(20), '"}']) { await new Promise((r) => setTimeout(r, 1)); yield Buffer.from(c) } }
  const req = Object.assign(Readable.from(chunks()), { method: 'POST', url: '/api/form', headers: { host: 'x.test', 'content-type': 'application/json', origin: 'https://x.test' } })
  expect((await h.fetch(toRequest(req as never, { origin: 'https://x.test', limit: 10 }))).status).toBe(413)
  const body = new ReadableStream({ pull(c) { c.error(new RangeError('something else')) } })
  const r = await call('/api/form', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body, duplex: 'half' } as RequestInit)
  expect(r.status).toBe(500)
})

test('#1597 review: through a real Node server, a chunked body over either limit gets its 413 (the socket stays open for it)', async () => {
  const { createServer } = await import('node:http')
  const big = defineHandler({ body: z.unknown(), bodyLimit: 1000 }, () => null)
  const plain = defineHandler({ body: z.unknown() }, () => null)
  const app = createHandler({}, { endpoints: { '/src/pages/api/own.ts': async () => ({ POST: big }), '/src/pages/api/adapter.ts': async () => ({ POST: plain }) } })
  const server = createServer(async (req, res) => {
    const r = await app.fetch(toRequest(req, { origin: 'http://x.test', limit: req.url === '/api/adapter' ? 1000 : 10_000_000 }))
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()))
  })
  await new Promise<void>((done) => server.listen(0, done))
  const { port } = server.address() as { port: number }
  const send = (path: string) => fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://x.test' }, duplex: 'half',
    body: new ReadableStream({ async start(c) { for (let i = 0; i < 100; i++) { c.enqueue(new Uint8Array(1000).fill(120)); await new Promise((r) => setTimeout(r, 1)) } c.close() } }),
  } as RequestInit)
  try {
    for (const path of ['/api/own', '/api/adapter']) expect((await send(path)).status, path).toBe(413)
  } finally { server.close() }
})

test('defineHandler(handler): without schemas, the handler gets the context and its data is sent as JSON', async () => {
  const { defineHandler } = await import('../../src/server/handler.ts')
  const app = createHandler({}, { endpoints: { '/src/pages/api/hi.ts': async () => ({ GET: defineHandler(({ query }) => ({ hi: query.name })) }) } })
  const r = await app.fetch(new Request('https://x.test/api/hi?name=Ada'))
  expect(await r.json()).toEqual({ hi: 'Ada' })
})

test('#1607: an error thrown while an endpoint\'s response streams reaches handleError() and the log; a client that leaves is no error', async () => {
  const heard: unknown[] = []
  const broke = new Error('the source broke')
  let cancelled = false
  const app = createHandler({}, {
    hooks: { handleError: ({ error }) => { heard.push(error) } },
    endpoints: {
      '/src/pages/api/breaks.ts': async () => ({ GET: () => new Response(new ReadableStream({ pull(c) { if (!c.desiredSize) return; c.enqueue(new TextEncoder().encode('first')); throw broke } })) }),
      '/src/pages/api/long.ts': async () => ({ GET: () => new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode('x')) }, cancel() { cancelled = true } })) }),
    },
  })
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const r = await app.fetch(new Request('https://x.test/api/breaks'))
    expect(r.status).toBe(200)
    await expect(r.text()).rejects.toThrow()
    expect(heard).toEqual([broke])
    expect(log.mock.calls.some((c) => String(c[0]).includes('src/pages/api/breaks.ts'))).toBe(true)
    const long = await app.fetch(new Request('https://x.test/api/long'))
    const reader = long.body!.getReader()
    await reader.read()
    await reader.cancel()
    expect(cancelled).toBe(true)
    expect(heard).toEqual([broke])
  } finally { log.mockRestore() }
})

test('#1608: a plain endpoint that reads a chunked body past the adapter limit answers 413, not 500, and nothing is reported', async () => {
  const { createServer } = await import('node:http')
  const heard: unknown[] = []
  const app = createHandler({}, {
    hooks: { handleError: ({ error }) => { heard.push(error) } },
    endpoints: { '/src/pages/api/plain.ts': async () => ({ POST: async ({ request }: { request: Request }) => new Response(String((await request.text()).length)) }) },
  })
  const server = createServer(async (req, res) => {
    const r = await app.fetch(toRequest(req, { origin: 'http://x.test', limit: 1000 }))
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()))
  })
  await new Promise<void>((done) => server.listen(0, done))
  const { port } = server.address() as { port: number }
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/plain`, {
      method: 'POST', headers: { origin: 'http://x.test' }, duplex: 'half',
      body: new ReadableStream({ async start(c) { for (let i = 0; i < 20; i++) { c.enqueue(new Uint8Array(1000).fill(120)); await new Promise((r) => setTimeout(r, 1)) } c.close() } }),
    } as RequestInit)
    expect(r.status).toBe(413)
    expect(r.headers.get('content-type')).toBe('application/problem+json')
    expect(heard).toEqual([])
  } finally { server.close() }
})

test('#1614: a form body streamed past bodyLimit (no Content-Length) still answers 413, and a JSON one too', async () => {
  const h = defineHandler({ body: z.object({ f: z.instanceof(File) }), bodyLimit: 1000 }, () => null)
  const form = new FormData(); form.append('f', new File([new Uint8Array(5000)], 'a.bin'))
  const encoded = new Response(form)
  const stream = (bytes: Uint8Array) => new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 500) c.enqueue(bytes.slice(i, i + 500)); c.close() } })
  const ctx = (request: Request) => ({ request, params: {}, url: new URL(request.url), cookies: {} as never, locals: {} })
  const r = await (h as any)(ctx(new Request('https://x.test/', { method: 'POST', headers: { 'content-type': encoded.headers.get('content-type')! }, body: stream(new Uint8Array(await encoded.arrayBuffer())), duplex: 'half' } as RequestInit)))
  expect(r.status).toBe(413)
  const j = defineHandler({ body: z.unknown(), bodyLimit: 1000 }, () => null)
  const rj = await (j as any)(ctx(new Request('https://x.test/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: stream(new TextEncoder().encode(JSON.stringify('x'.repeat(5000)))), duplex: 'half' } as RequestInit)))
  expect(rj.status).toBe(413)
})

test('#1605 review: a defineHandler() without its own bodyLimit takes its file\'s config.bodyLimit before the site\'s', async () => {
  const { createHandler } = await import('../../src/server/handler.ts')
  const { defineHandler } = await import('../../src/server/endpoint.ts')
  const body = { '~standard': { version: 1 as const, vendor: 't', validate: (v: unknown) => ({ value: v }) } }
  const POST = defineHandler({ body }, ({ body }) => ({ n: String(body).length }))
  const app = createHandler({}, { bodyLimit: 1000, endpoints: { '/src/pages/api/x.ts': async () => ({ POST, config: { bodyLimit: 5000 } }) } } as never)
  const send = (n: number) => app.fetch(new Request('https://x.test/api/x', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body: JSON.stringify('x'.repeat(n)) }))
  expect(await (await send(3000)).json()).toEqual({ n: 3000 })
  expect((await send(6000)).status).toBe(413)
})

test('#1605 review: cancelling an endpoint\'s body while a read is pending reports nothing', async () => {
  const { createHandler } = await import('../../src/server/handler.ts')
  const reported: unknown[] = []
  const GET = () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1])) }, pull: () => new Promise(() => {}) }))
  const app = createHandler({}, { endpoints: { '/src/pages/api/s.ts': async () => ({ GET }) }, hooks: { handleError: (e: unknown) => { reported.push(e) } } } as never)
  const log = console.error
  console.error = (...a: unknown[]) => reported.push(a)
  try {
    const reader = (await app.fetch(new Request('https://x.test/api/s'))).body!.getReader()
    await reader.read()
    const pending = reader.read()
    await reader.cancel()
    await pending
    await new Promise((r) => setTimeout(r, 20))
  } finally {
    console.error = log
  }
  expect(reported).toEqual([])
})

const post = (body: string) => call('/api/nested', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://x.test' }, body })

test("#1754: dotted names (a bound field's path) arrive as nested data; indices 0 to n-1 as an array", async () => {
  const r = await (await post('account.email=a%40b.co&account.terms=on&rows.0.name=x&rows.1.name=y&rows.1.tags=p&rows.1.tags=q&plain=1')).json()
  expect(r.body).toEqual({ plain: '1', account: { email: 'a@b.co', terms: 'on' }, rows: [{ name: 'x' }, { name: 'y', tags: ['p', 'q'] }] })
})

test('#1754: a dotted name that collides with another stays as sent; keys that could reach a prototype, or empty ones, stay flat', async () => {
  const r = await (await post('a.b=2&a=1&__proto__.x=1&constructor.prototype.x=1&c..d=1&e.=1&big.99999999=1')).json()
  expect(r.body).toEqual({ a: '1', 'a.b': '2', '__proto__.x': '1', 'constructor.prototype.x': '1', 'c..d': '1', 'e.': '1', big: { 99999999: '1' } })
  expect(r.polluted).toBe(null)
})

test('#1754: a name nested deeper than 32 levels stays flat', async () => {
  const deep = Array.from({ length: 40 }, (_, i) => `k${i}`).join('.')
  const r = await (await post(`${deep}=1`)).json()
  expect(r.body).toEqual({ [deep]: '1' })
})

test('#1777 review: two dotted names where one is the start of the other both stay as sent, in either order', async () => {
  for (const sent of ['a.b.c=1&a.b=2&x.y=3', 'a.b=2&a.b.c=1&x.y=3']) {
    const r = await (await post(sent)).json()
    expect(r.body, sent).toEqual({ 'a.b.c': '1', 'a.b': '2', x: { y: '3' } })
  }
})

test('#1777 review: names 0.name and 1.name arrive as an array, as nested ones do', async () => {
  const r = await (await post('0.name=x&1.name=y')).json()
  expect(r.body).toEqual([{ name: 'x' }, { name: 'y' }])
})

test('#1777 review: a name with hundreds of thousands of dots is answered at once, flat (no work for every leading part)', async () => {
  const deep = 'a' + '.a'.repeat(300_000)
  const t = performance.now()
  const r = await (await post(`${deep}=1&b.c=2`)).json()
  expect(performance.now() - t).toBeLessThan(2000)
  expect(r.body).toEqual({ [deep]: '1', b: { c: '2' } })
})

test('#1922: a body of a type the schema can\'t read (text/plain, none given) is a 415 naming the types it reads', async () => {
  for (const headers of [{ origin: 'https://x.test', 'content-type': 'text/plain;charset=UTF-8' }, { origin: 'https://x.test' }] as Record<string, string>[]) {
    const r = await call('/api/users/7', { method: 'PATCH', headers, body: JSON.stringify({ name: 'a' }) })
    expect(r.status).toBe(415)
    expect(await r.json()).toMatchObject({ status: 415, title: 'Unsupported Media Type', accept: ['application/json', 'application/x-www-form-urlencoded', 'multipart/form-data'] })
  }
  // no body at all: the schema decides, as before
  const empty = await call('/api/async', { method: 'POST', headers: { origin: 'https://x.test' } })
  expect([empty.status, await empty.json()]).toEqual([200, { got: undefined }])
})

test('#1941: a stream error in a Response from a load() or handle() is reported too, as an endpoint\'s is', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  const broken = () => new Response(new ReadableStream({ pull(c) { c.error(new Error('source broke')) } }))
  for (const [where, options] of [
    ['load', { modes: { '/p': 'server' }, data: { '/src/pages/p.load.ts': async () => ({ load: broken }) } }],
    ['handle', {}],
  ] as const) {
    const reported: unknown[] = []
    const site = createHandler({ '/src/pages/p.tscl': async () => ({ render: () => '<p>p</p>' }) }, {
      ...options,
      hooks: { ...(where === 'handle' && { handle: broken }), handleError: ({ error }: { error: unknown }) => void reported.push(error) },
    } as never)
    const res = await site.fetch(new Request('http://x/p'))
    await expect(res.text()).rejects.toThrow('source broke')
    expect([where, (reported[0] as Error)?.message]).toEqual([where, 'source broke'])
  }
  errors.mockRestore()
})

test('#1941 CI: the watched Response keeps clarusjs\'s marks only, not a runtime\'s own symbols (Node 22 and 24 keep the body under one)', async () => {
  const internal = Symbol('runtime state')
  const site = createHandler({}, {
    endpoints: { '/src/pages/api/x.ts': async () => ({ GET: () => {
      const res = new Response('ok')
      Object.defineProperty(res, internal, { value: 'the old body' })
      Object.defineProperty(res, Symbol.for('clarusjs.mark-test'), { value: 1 })
      return res
    } }) },
  } as never)
  const res = await site.fetch(new Request('http://x/api/x'))
  expect(Object.getOwnPropertySymbols(res)).not.toContain(internal)
  expect((res as unknown as Record<symbol, unknown>)[Symbol.for('clarusjs.mark-test')]).toBe(1)
  expect(await res.text()).toBe('ok')
})
