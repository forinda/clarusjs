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

