// The second audit sweep's handler findings (#2071), one test or more per issue.
import { expect, test, vi } from 'vitest'
import { createHandler, error, redirect } from '../../src/server/handler.ts'
import { eventStream } from '../../src/server/event-stream.ts'

const page = (html: string) => async () => ({ render: () => html })

test('#1999 handleError hears every request that fails, even when two fail with the same error object (a rejected shared promise)', async () => {
  const handleError = vi.fn()
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const db = Promise.reject(new Error('db unreachable'))
  db.catch(() => {})
  const h = createHandler(
    { '/src/pages/a.tscl': page('<p>a</p>') },
    { modes: { '/a': 'server' }, data: { '/src/pages/a.load.ts': async () => ({ load: async () => { await db; return {} } }) as never }, hooks: { handleError } },
  )
  expect((await h.fetch(new Request('https://x.test/a'))).status).toBe(500)
  expect((await h.fetch(new Request('https://x.test/a?second'))).status).toBe(500)
  err.mockRestore()
  expect(handleError.mock.calls.map(([c]) => new URL(c.request.url).search)).toEqual(['', '?second'])
})

test('#2000 an endpoint whose body read fails because the client left is not reported to handleError', async () => {
  const handleError = vi.fn()
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const h = createHandler(
    { '/src/pages/index.tscl': page('<p>x</p>') },
    { endpoints: { '/src/pages/api/up.ts': async () => ({ POST: async ({ request }: any) => new Response(await request.text()) }) }, hooks: { handleError } },
  )
  const gone = new AbortController()
  let n = 0
  const body = new ReadableStream({ async pull(c) { if (n++ === 0) { c.enqueue(new TextEncoder().encode('x')); return } await new Promise((r) => setTimeout(r, 10)); gone.abort(); c.error(new Error('aborted')) } })
  const r = await h.fetch(new Request('https://x.test/api/up', { method: 'POST', body, duplex: 'half', signal: gone.signal } as RequestInit))
  expect(handleError).not.toHaveBeenCalled()
  expect(r.status).not.toBe(500)
  err.mockRestore()
})

test('#2001 handle() that replaces resolve()\'s answer cancels it: an event stream behind it stops', async () => {
  let signal: AbortSignal | undefined
  const make = (handle: any) => createHandler(
    { '/src/pages/index.tscl': page('<p>x</p>') },
    { endpoints: { '/src/pages/api/events.ts': async () => ({ GET: () => eventStream(async (s) => { signal = s.signal; await new Promise<void>((done) => s.signal.addEventListener('abort', () => done())) }) }) }, hooks: { handle } },
  )
  const r = await make(async ({ resolve }: any) => { await resolve(); return new Response('maintenance', { status: 503 }) }).fetch(new Request('https://x.test/api/events'))
  expect(await r.text()).toBe('maintenance')
  await new Promise((d) => setTimeout(d, 20))
  expect(signal?.aborted, 'the replaced stream source is still running').toBe(true)
})

test('#2001 handle() that throws after resolve() cancels resolve()\'s answer: an event stream behind it stops', async () => {
  let signal: AbortSignal | undefined
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const h = createHandler(
    { '/src/pages/index.tscl': page('<p>x</p>') },
    { endpoints: { '/src/pages/api/events.ts': async () => ({ GET: () => eventStream(async (s) => { signal = s.signal; await new Promise<void>((done) => s.signal.addEventListener('abort', () => done())) }) }) }, hooks: { handle: async ({ resolve }) => { await resolve(); throw new Error('after') } } },
  )
  const r = await h.fetch(new Request('https://x.test/api/events'))
  expect(r.status).toBe(500)
  await new Promise((d) => setTimeout(d, 20))
  err.mockRestore()
  expect(signal?.aborted, 'the dropped stream source is still running').toBe(true)
})

test('#2001 a copy of resolve()\'s answer that handle() sends (new headers, its body) still streams', async () => {
  const h = createHandler(
    { '/src/pages/index.tscl': page('<p>x</p>') },
    { endpoints: { '/src/pages/api/events.ts': async () => ({ GET: () => eventStream(async (s) => { s.send({ data: 'one' }) }) }) }, hooks: { handle: async ({ resolve }) => { const r = await resolve(); const copy = new Response(r.body, r); copy.headers.set('x-a', '1'); return copy } } },
  )
  const r = await h.fetch(new Request('https://x.test/api/events'))
  expect(r.headers.get('x-a')).toBe('1')
  expect(await r.text()).toContain('data: one')
})

test('#2001 review: an answer of handle()\'s that reads resolve()\'s body late (a prefix, then pull()) gets all of it', async () => {
  const h = createHandler(
    { '/src/pages/index.tscl': page('<p>x</p>') },
    { endpoints: { '/src/pages/api/events.ts': async () => ({ GET: () => eventStream(async (s) => { s.send({ data: 'one' }) }) }) }, hooks: { handle: async ({ resolve }) => {
      const r = await resolve()
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
      return new Response(new ReadableStream<Uint8Array>({
        start(c) { c.enqueue(new TextEncoder().encode('prefix\n')) },
        async pull(c) { reader ??= r.body!.getReader(); const { done, value } = await reader.read(); if (done) c.close(); else c.enqueue(value) },
      }), { headers: { 'content-type': 'text/event-stream' } })
    } } },
  )
  const text = await (await h.fetch(new Request('https://x.test/api/events'))).text()
  expect(text).toContain('prefix')
  expect(text).toContain('data: one')
})

test('#2002 a form POST whose guard answers error(403) gets the site 403 page, as a GET does', async () => {
  const h = createHandler(
    { '/src/pages/admin/index.tscl': page('<h1>admin</h1>'), '/src/pages/403.tscl': page('<h1>Forbidden page</h1>'), '/src/pages/404.tscl': page('<h1>Missing page</h1>') },
    {
      modes: { '/admin': 'server', '/403': 'server', '/404': 'server' },
      guards: { '/src/pages/admin/+guard.ts': async () => ({ guard: () => error(403) }) },
      data: { '/src/pages/admin/index.load.ts': async () => ({ POST: () => new Response('ok') }) as never },
    },
  )
  const get = await h.fetch(new Request('https://x.test/admin'))
  expect(get.status).toBe(403)
  expect(await get.text()).toContain('Forbidden page')
  const post = await h.fetch(new Request('https://x.test/admin', { method: 'POST', headers: { origin: 'https://x.test' }, body: 'a=1' }))
  expect(post.status).toBe(403)
  expect(await post.text()).toContain('Forbidden page')
})

test('#2002 a POST to a path no page has gets the site 404 page, as a GET does', async () => {
  const h = createHandler(
    { '/src/pages/index.tscl': page('<h1>home</h1>'), '/src/pages/404.tscl': page('<h1>Missing page</h1>') },
    { modes: { '/404': 'server' } },
  )
  const get = await h.fetch(new Request('https://x.test/nope'))
  expect(await get.text()).toContain('Missing page')
  const post = await h.fetch(new Request('https://x.test/nope', { method: 'POST', headers: { origin: 'https://x.test' }, body: 'a=1' }))
  expect(post.status).toBe(404)
  expect(await post.text()).toContain('Missing page')
})

test('#2002 a form POST whose action throws gets the site 500 page, as a GET whose load throws does', async () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const h = createHandler(
    { '/src/pages/form.tscl': page('<h1>form</h1>'), '/src/pages/500.tscl': page('<h1>Oops page</h1>') },
    {
      modes: { '/form': 'server', '/500': 'server' },
      data: { '/src/pages/form.load.ts': async () => ({ POST: () => { throw new Error('db down') }, load: () => { throw new Error('db down') } }) as never },
    },
  )
  const get = await h.fetch(new Request('https://x.test/form'))
  expect(await get.text()).toContain('Oops page')
  const post = await h.fetch(new Request('https://x.test/form', { method: 'POST', headers: { origin: 'https://x.test' }, body: 'a=1' }))
  expect(post.status).toBe(500)
  expect(await post.text()).toContain('Oops page')
  err.mockRestore()
})

test('#2005 cookies.set: a maxAge that is not a number, or an invalid Date, is refused (not written as Max-Age=NaN)', async () => {
  const make = (opts: object) => createHandler(
    { '/src/pages/a.tscl': page('<p>a</p>') },
    { modes: { '/a': 'server' }, data: { '/src/pages/a.load.ts': async () => ({ load: ({ cookies }: any) => { cookies.set('s', '1', opts); return {} } }) as never } },
  )
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const opts of [{ maxAge: Number('x') }, { maxAge: Infinity }, { expires: new Date('nope') }]) {
    const r = await make(opts).fetch(new Request('https://x.test/a'))
    // either refused (500) or never an invalid attribute
    const set = r.headers.get('set-cookie') ?? ''
    expect(set, JSON.stringify(opts)).not.toMatch(/NaN|Infinity|Invalid Date/)
  }
  err.mockRestore()
})

test('#2006 cookies.set(sameSite: none) in dev still carries Secure (browsers drop SameSite=None without it; localhost takes Secure)', async () => {
  const h = createHandler(
    { '/src/pages/a.tscl': page('<p>a</p>') },
    { dev: true, modes: { '/a': 'server' }, data: { '/src/pages/a.load.ts': async () => ({ load: ({ cookies }: any) => { cookies.set('embed', '1', { sameSite: 'none' }); return {} } }) as never } },
  )
  const r = await h.fetch(new Request('http://localhost:5173/a'))
  expect(r.headers.get('set-cookie')).toContain('SameSite=None; Secure')
})

test('#2007 eventStream keepAlive 0 or negative is refused, not a ping every millisecond', async () => {
  expect(() => eventStream(async () => {}, { keepAlive: 0 })).toThrow(/keepAlive/)
  expect(() => eventStream(async () => {}, { keepAlive: -1 })).toThrow(/keepAlive/)
  expect(() => eventStream(async () => {}, { keepAlive: Number.NaN })).toThrow(/keepAlive/)
})
