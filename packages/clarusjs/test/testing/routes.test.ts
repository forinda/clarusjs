// #2152: a route's load(), endpoint or guard called with the context the server builds, through the server's own
// handler (cookies, status(), cache(), the write check, handle()'s locals), without a build, so vi.mock() reaches what
// the module imports.
import { expect, expectTypeOf, test, vi } from 'vitest'
import { error, fail, redirect, type GuardContext, type LoadContext } from '../../src/server/handler.ts'
import { callEndpoint, callGuard, callLoad } from '../../src/testing.ts'

test('callLoad(): what load() returned, with the route\'s params, cookies and locals; its status and answer', async () => {
  const page = {
    load({ params, cookies, locals, url, status, cache }: LoadContext<{ workspaceId: string }>) {
      if (url.searchParams.get('missing')) status(404)
      cache('public, max-age=60')
      return { workspace: params.workspaceId, session: cookies.get('session'), user: (locals as { user?: string }).user }
    },
  }
  const { data, status, response } = await callLoad(page, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'abc' }, locals: { user: 'ada' } })
  expect(data).toEqual({ workspace: 'abc', session: undefined, user: 'ada' })
  expect(status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('public, max-age=60')
  // with a cookie: the server's own rule, private
  const signed = await callLoad(page, { route: '/workspace/[workspaceId]/services', url: '/workspace/abc/services?missing=1', cookies: { session: 's1' } })
  expect(signed.data).toEqual({ workspace: 'abc', session: 's1', user: undefined })
  expect(signed.status).toBe(404)
  expect(signed.response.headers.get('cache-control')).toBe('private, no-store')
})

test('callLoad(): a Response load() answers with is the answer, and data is undefined', async () => {
  const gone = await callLoad({ load: () => error(404) })
  expect(gone.data).toBe(undefined)
  expect(gone.status).toBe(404)
  const moved = await callLoad({ load: () => redirect('/login') }, { route: '/account' })
  expect([moved.status, moved.response.headers.get('location')]).toEqual([302, '/login'])
})

test('callLoad(): a cookie load() sets is on the answer; a load() that throws rejects, as in dev', async () => {
  const { response } = await callLoad({ load: ({ cookies }: LoadContext) => { cookies.set('seen', '1'); return {} } })
  expect(response.headers.get('set-cookie')).toMatch(/^seen=1/)
  await expect(callLoad({ load: () => { throw new Error('db down') } })).rejects.toThrow('db down')
})

test('callEndpoint(): the Response, a JSON body sent as one; the write check as the server makes it', async () => {
  const api = { async POST({ request, params }: Omit<LoadContext<{ id: string }>, 'status' | 'cache'>) { return Response.json({ id: params.id, got: await request.json() }) } }
  const res = await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' }, method: 'POST', body: { to: 'monday' } })
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ id: '42', got: { to: 'monday' } })
  // from another site: refused, as the server refuses it
  const other = await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' }, method: 'POST', body: { to: 'monday' }, headers: { origin: 'https://evil.test' } })
  expect(other.status).toBe(403)
  // a method it doesn't have
  expect((await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' } })).status).toBe(405)
})

test('callGuard(): its Response, or undefined when it lets the request through; what it put in locals is there after', async () => {
  const guard = {
    guard({ locals, params }: GuardContext<{ workspaceId: string }>) {
      if (params.workspaceId !== 'mine') return error(404)
      ;(locals as { nav?: string[] }).nav = ['services']
    },
  }
  expect((await callGuard(guard, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'other' } }))?.status).toBe(404)
  const locals: { nav?: string[] } = {}
  expect(await callGuard(guard, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'mine' }, locals })).toBe(undefined)
  expect(locals.nav).toEqual(['services'])
})

// vi.mock() reaches what the module imports: the module is the test's own import, not a built bundle's
vi.mock('./fixtures/db.ts', () => ({ workspaceNav: async (id: string) => (id === 'abc' ? ['services', 'staff'] : undefined) }))

test('callLoad(): vi.mock() reaches the load() module\'s imports; a page\'s form POST with fail() renders it again', async () => {
  const page = await import('./fixtures/services.load.ts')
  const route = '/workspace/[workspaceId]/services'
  expect((await callLoad(page, { route, params: { workspaceId: 'abc' } })).data).toEqual({ nav: ['services', 'staff'], errors: undefined })
  expect((await callLoad(page, { route, params: { workspaceId: 'nope' } })).status).toBe(404)
  const posted = await callLoad(page, { route, params: { workspaceId: 'abc' }, method: 'POST', body: new URLSearchParams({ name: '' }) })
  expect(posted.status).toBe(400)
  expect(posted.data).toEqual({ nav: ['services', 'staff'], errors: { name: 'Required' } })
})

// review of #2158
test('the url alone picks the route; catch-all params keep their slashes, an optional one may be left out', async () => {
  const echo = { load: ({ params, url }: LoadContext) => ({ params, q: url.searchParams.get('q') }) }
  expect(await callLoad(echo, { url: '/account?q=1' })).toMatchObject({ status: 200, data: { params: {}, q: '1' } })
  expect((await callLoad(echo, { route: '/docs/[...slug]', params: { slug: 'a/b c' } })).data).toEqual({ params: { slug: 'a/b c' }, q: null })
  expect((await callLoad(echo, { route: '/docs/[[...slug]]', params: { slug: 'a/b' } })).data).toEqual({ params: { slug: 'a/b' }, q: null })
  expect((await callLoad(echo, { route: '/docs/[[...slug]]' })).status).toBe(200)
})

test('a write to an absolute url carries that url\'s origin', async () => {
  const api = { POST: () => new Response('ok') }
  expect((await callEndpoint(api, { route: '/api', url: 'https://example.test/api', method: 'POST' })).status).toBe(200)
})

test('a module without load(): a POST-only page answers fail() as the server does', async () => {
  expect((await callLoad({})).status).toBe(200)
  const posted = await callLoad({ POST: () => fail(400, { errors: { name: 'Required' } }) }, { method: 'POST', body: new URLSearchParams() })
  expect(posted.status).toBe(400)
})

test('locals are copied back when a guard refuses and after an endpoint', async () => {
  const locals: Record<string, unknown> = {}
  const guard = { guard: ({ locals: l }: GuardContext) => { (l as Record<string, unknown>).added = 2; return error(403) } }
  expect((await callGuard(guard, { route: '/admin', locals }))?.status).toBe(403)
  expect(locals.added).toBe(2)
  const seen: Record<string, unknown> = {}
  await callEndpoint({ GET: ({ locals: l }: { locals: object }) => { (l as Record<string, unknown>).hit = true; return new Response('') } }, { route: '/api', locals: seen })
  expect(seen.hit).toBe(true)
})

test('callGuard(): a guard that lets a POST or an OPTIONS through gives undefined; it runs for each', async () => {
  let runs = 0
  const guard = { guard: () => { runs++ } }
  expect(await callGuard(guard, { route: '/admin', method: 'POST' })).toBe(undefined)
  expect(await callGuard(guard, { route: '/admin', method: 'OPTIONS' })).toBe(undefined)
  expect(runs).toBe(2)
})

test('callLoad()\'s data is typed from load()', async () => {
  const { data } = await callLoad({ load: () => (Math.random() > 2 ? error(404) : { name: 'Ada' }) })
  expectTypeOf(data).toEqualTypeOf<{ name: string } | undefined>()
  expectTypeOf((await callLoad({})).data).toEqualTypeOf<undefined>()
})

// #2174: a signal on the call becomes the request's, so a test closes the event stream it opened, as a visitor
// leaving the page does on the server
test('callEndpoint(): signal reaches request.signal, and aborting it ends an event stream', async () => {
  let ticks = 0
  let closed = false
  const stream = {
    GET: ({ request }: { request: Request }) => {
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('event: hello\ndata: 1\n\n'))
          const timer = setInterval(() => { ticks++; controller.enqueue(encoder.encode(': tick\n\n')) }, 5)
          request.signal.addEventListener('abort', () => { clearInterval(timer); closed = true; controller.close() })
        },
      })
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
    },
  }
  const stop = new AbortController()
  const answer = await callEndpoint(stream, { route: '/live', signal: stop.signal })
  const reader = answer.body!.getReader()
  const first = new TextDecoder().decode((await reader.read()).value)
  expect(first).toContain('event: hello')
  stop.abort()
  expect(closed).toBe(true)
  const seen = ticks
  await new Promise((r) => setTimeout(r, 30))
  expect(ticks).toBe(seen) // the interval stopped with the stream
})
