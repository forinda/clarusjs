// #2127: a folder's +around.ts wraps what every route under it answers, after the guards allowed the request: outer
// folder first, around(context, next) gets the answer next() gives and returns the one sent. Returning without calling
// next() answers instead (an allowance spent); calling it then changing the answer adds headers or counts. Pages
// (GET and POST), a client route's __data.json and endpoints all go through it; a route built once can't have one.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const order: string[] = []
const h = createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/account/index.tscl': async () => ({ render: (p: any) => `<h1>account ${p.who}</h1>` }),
    '/src/pages/account/codes/index.tscl': async () => ({ render: () => '<h1>codes</h1>' }),
    '/src/pages/app/index.tscl': async () => ({ render: () => '<h1>app</h1>' }),
    '/src/pages/public/index.tscl': async () => ({ render: () => '<h1>public</h1>' }),
  },
  {
    modes: { '/account/*': 'server', '/account': 'server', '/app': 'client' },
    client: { '/src/pages/app/index.tscl': '/app.js' },
    data: {
      '/src/pages/account/index.load.ts': async () => ({ load: ({ locals }: any) => { order.push('load'); return { who: locals.who } } }),
      '/src/pages/account/codes/index.load.ts': async () => ({ load: () => ({}), POST: () => { order.push('post'); return new Response(null, { status: 303, headers: { location: '/account/codes?sent=1' } }) } }),
      '/src/pages/app/index.load.ts': async () => ({ load: () => ({ n: 1 }) }),
    },
    guards: {
      '/src/pages/account/+guard.ts': async () => ({ guard: ({ cookies, locals }: any) => { order.push('guard'); if (!cookies.get('user')) return new Response('sign in', { status: 401 }); locals.who = cookies.get('user') } }),
    },
    arounds: {
      '/src/pages/account/+around.ts': async () => ({
        around: async ({ locals }: any, next: () => Promise<Response>) => {
          order.push(`outer ${locals.who}`)
          const response = await next()
          order.push(`outer got ${response.status}`)
          response.headers.set('cache-control', 'private, no-store')
          return response
        },
      }),
      '/src/pages/account/codes/+around.ts': async () => ({
        around: ({ request }: any, next: () => Promise<Response>) => {
          order.push('codes')
          if (new URL(request.url).searchParams.has('spent')) return new Response(null, { status: 303, headers: { location: '/account/codes?too-many=1' } })
          return next()
        },
      }),
      '/src/pages/app/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { const r = await next(); r.headers.set('x-app', '1'); return r } }),
    },
    endpoints: { '/src/pages/account/api.ts': async () => ({ GET: ({ locals }: any) => { order.push('endpoint'); return Response.json({ who: locals.who }) } }) },
  },
)
const get = (path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, { ...init, headers: { cookie: 'user=ada', origin: 'https://x.test', ...init.headers } }))

test('a page: guard, then outer and inner arounds, then load; the outer one sets a header on the answer', async () => {
  order.length = 0
  const r = await get('/account')
  expect(await r.text()).toContain('<h1>account ada</h1>')
  expect(r.headers.get('cache-control')).toBe('private, no-store')
  expect(order).toEqual(['guard', 'outer ada', 'load', 'outer got 200'])
})

test('nested: both run, outer first; an inner one returning without next() is the answer, which the outer still sees', async () => {
  order.length = 0
  const r = await get('/account/codes?spent=1')
  expect(r.status).toBe(303)
  expect(r.headers.get('location')).toBe('/account/codes?too-many=1')
  expect(r.headers.get('cache-control')).toBe('private, no-store')
  expect(order).toEqual(['guard', 'outer ada', 'codes', 'outer got 303'])
})

test("a page's POST and an endpoint go through it too", async () => {
  order.length = 0
  const posted = await get('/account/codes', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'x=1' })
  expect(posted.status).toBe(303)
  expect(order).toEqual(['guard', 'outer ada', 'codes', 'post', 'outer got 303'])
  order.length = 0
  const api = await get('/account/api')
  expect(await api.json()).toEqual({ who: 'ada' })
  expect(api.headers.get('cache-control')).toBe('private, no-store')
  expect(order).toEqual(['guard', 'outer ada', 'endpoint', 'outer got 200'])
})

test('a request the guard refuses never reaches the around hooks', async () => {
  order.length = 0
  const r = await h.fetch(new Request('https://x.test/account'))
  expect(r.status).toBe(401)
  expect(order).toEqual(['guard'])
})

test("a client route's __data.json goes through it", async () => {
  const r = await h.fetch(new Request('https://x.test/app/__data.json'))
  expect(r.headers.get('x-app')).toBe('1')
})

test('a page without one is untouched', async () => {
  const r = await h.fetch(new Request('https://x.test/public'))
  expect(r.headers.get('cache-control')).not.toBe('private, no-store')
})

test('an around over a route built once is an error naming it; one returning no Response is an error naming it', async () => {
  const page = async () => ({ render: () => 'x' })
  const once = createHandler({ '/src/pages/docs/index.tscl': page }, { arounds: { '/src/pages/docs/+around.ts': async () => ({ around: (_: unknown, next: () => Promise<Response>) => next() }) } })
  const r = await once.fetch(new Request('https://x.test/docs'))
  expect(r.status).toBe(500)
  const bad = createHandler({ '/src/pages/a/index.tscl': page }, { modes: { '/a': 'server' }, arounds: { '/src/pages/a/+around.ts': async () => ({ around: (() => 'nope') as never }) } })
  const errors: unknown[] = []
  const r2 = await createHandler({ '/src/pages/a/index.tscl': page }, { dev: true, modes: { '/a': 'server' }, arounds: { '/src/pages/a/+around.ts': async () => ({ around: (() => 'nope') as never }) } }).fetch(new Request('https://x.test/a')).catch((e: Error) => { errors.push(e.message); return undefined })
  expect(r2 === undefined || r2.status === 500).toBe(true)
  expect((await bad.fetch(new Request('https://x.test/a'))).status).toBe(500)
  expect(String(errors[0] ?? '')).toMatch(/src\/pages\/a\/\+around\.ts: around\(\) returned "nope": return the Response next\(\) gives, or one of your own/)
})

test('review: a cross-site POST, to an endpoint or a page, is refused before any around hook runs', async () => {
  const ran: string[] = []
  const site = createHandler(
    { '/src/pages/w/index.tscl': async () => ({ render: () => 'w' }) },
    {
      modes: { '/w': 'server', '/w/*': 'server' },
      data: { '/src/pages/w/index.load.ts': async () => ({ load: () => ({}), POST: () => new Response('posted') }) },
      arounds: { '/src/pages/w/+around.ts': async () => ({ around: (_: unknown, next: () => Promise<Response>) => { ran.push('around'); return next() } }) },
      endpoints: { '/src/pages/w/api.ts': async () => ({ POST: () => new Response('done') }) },
      site: { url: 'https://x.test' },
    },
  )
  const cross = (path: string) => site.fetch(new Request(`https://x.test${path}`, { method: 'POST', headers: { origin: 'https://evil.test', 'content-type': 'application/x-www-form-urlencoded' }, body: 'a=1' }))
  expect((await cross('/w/api')).status).toBe(403)
  expect((await cross('/w')).status).toBe(403)
  expect(ran).toEqual([])
})

test("review: an endpoint answered by a hook alone is the visitor's: private, no-store", async () => {
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: { '/src/pages/q/+around.ts': async () => ({ around: () => new Response('too many', { status: 429 }) }) },
      endpoints: { '/src/pages/q/api.ts': async () => ({ GET: () => Response.json({ public: true }) }) },
    },
  )
  const r = await site.fetch(new Request('https://x.test/q/api'))
  expect(r.status).toBe(429)
  expect(r.headers.get('cache-control')).toBe('private, no-store')
})

test("review: a store a +around.ts module sets as it loads is everyone's", async () => {
  const site = createHandler(
    { '/src/pages/s/index.tscl': async () => ({ render: () => 's' }) },
    { modes: { '/s': 'server' }, arounds: { '/src/pages/s/+around.ts': () => import('../fixtures/stores/around-store.ts') as never } },
  )
  expect((await site.fetch(new Request('https://x.test/s'))).headers.get('x-mode')).toBe('loaded')
  expect((await site.fetch(new Request('https://x.test/s'))).headers.get('x-mode')).toBe('loaded')
})

test('review: a cross-site write with a method the route has no handler for never reaches a hook either; without a hook it is a 405 as before', async () => {
  const ran: string[] = []
  const site = createHandler(
    { '/src/pages/w/index.tscl': async () => ({ render: () => 'w' }), '/src/pages/open/index.tscl': async () => ({ render: () => 'o' }) },
    {
      modes: { '/w': 'server', '/w/*': 'server', '/open': 'server' },
      arounds: { '/src/pages/w/+around.ts': async () => ({ around: (_: unknown, next: () => Promise<Response>) => { ran.push('around'); return next() } }) },
      endpoints: { '/src/pages/w/api.ts': async () => ({ GET: () => new Response('read') }), '/src/pages/open/api.ts': async () => ({ GET: () => new Response('read') }) },
      site: { url: 'https://x.test' },
    },
  )
  const cross = (path: string, method: string) => site.fetch(new Request(`https://x.test${path}`, { method, headers: { origin: 'https://evil.test' }, body: 'a=1' }))
  expect((await cross('/w/api', 'DELETE')).status).toBe(403)
  expect((await cross('/w', 'PUT')).status).toBe(405) // a page takes no PUT: answered before guards and hooks
  expect((await cross('/w', 'POST')).status).toBe(403)
  expect(ran).toEqual([])
  expect((await cross('/open/api', 'DELETE')).status).toBe(405)
})

test("review: a hook that calls next() but sends a Response of its own makes it the visitor's", async () => {
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: { '/src/pages/q/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { await next(); return new Response('replaced') } }) },
      endpoints: { '/src/pages/q/api.ts': async () => ({ GET: () => Response.json({ public: true }) }) },
    },
  )
  const r = await site.fetch(new Request('https://x.test/q/api'))
  expect(await r.text()).toBe('replaced')
  expect(r.headers.get('cache-control')).toBe('private, no-store')
})

test('review: the inner answer a hook replaces, or throws after, is cancelled (an event stream behind it stops)', async () => {
  const cancelled: string[] = []
  const stream = (name: string) => new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode('tick')) }, cancel() { cancelled.push(name) } }))
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: {
        '/src/pages/a/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { await next(); return new Response('replaced') } }),
        '/src/pages/b/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { await next(); throw new Error('after next') } }),
        '/src/pages/c/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { await next(); return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('own')); c.close() } })) } }),
      },
      endpoints: { '/src/pages/a/api.ts': async () => ({ GET: () => stream('a') }), '/src/pages/b/api.ts': async () => ({ GET: () => stream('b') }), '/src/pages/c/api.ts': async () => ({ GET: () => stream('c') }) },
    },
  )
  const quiet = console.error
  console.error = () => {}
  try {
    expect(await (await site.fetch(new Request('https://x.test/a/api'))).text()).toBe('replaced')
    expect((await site.fetch(new Request('https://x.test/b/api'))).status).toBe(500)
    const c = await site.fetch(new Request('https://x.test/c/api'))
    expect(cancelled).not.toContain('c') // not until its own body is sent
    expect(await c.text()).toBe('own')
  } finally { console.error = quiet }
  await new Promise((r) => setTimeout(r, 0))
  expect(cancelled.sort()).toEqual(['a', 'b', 'c'])
})

test('review: a hook that gives up on next() (a timeout) answers at once, though the inner answer never comes', async () => {
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: { '/src/pages/t/+around.ts': async () => ({ around: (_: unknown, next: () => Promise<Response>) => { void next(); return new Response('timed out', { status: 504 }) } }) },
      endpoints: { '/src/pages/t/api.ts': async () => ({ GET: () => new Promise<Response>(() => {}) }) },
    },
  )
  const r = await site.fetch(new Request('https://x.test/t/api'))
  expect(r.status).toBe(504)
  expect(await r.text()).toBe('timed out')
})

test("review: an inner answer that fails after a hook gave up on it is no unhandled rejection", async () => {
  const unhandled: unknown[] = []
  const on = (e: unknown) => unhandled.push(e)
  process.on('unhandledRejection', on)
  try {
    const site = createHandler(
      { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
      {
        arounds: { '/src/pages/f/+around.ts': async () => ({ around: (_: unknown, next: () => Promise<Response>) => { void next(); return new Response('gave up', { status: 504 }) } }) },
        // in dev an endpoint's error is thrown (for the dev server to show): the inner answer rejects, late
        endpoints: { '/src/pages/f/api.ts': async () => ({ GET: async () => { await new Promise((r) => setTimeout(r, 10)); throw new Error('failed late') } }) },
        dev: true,
      },
    )
    const quiet = console.error
    console.error = () => {}
    try { expect((await site.fetch(new Request('https://x.test/f/api'))).status).toBe(504) } finally { setTimeout(() => { console.error = quiet }, 100) }
    await new Promise((r) => setTimeout(r, 100))
    expect(unhandled).toEqual([])
  } finally { process.off('unhandledRejection', on) }
})

test("review: a hook's own body that errors still cancels the inner answer it replaced; so does handle()'s", async () => {
  const cancelled: string[] = []
  const stream = (name: string) => new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode('tick')) }, cancel() { cancelled.push(name) } }))
  const failing = () => new Response(new ReadableStream({ pull() { throw new Error('broke') } }))
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: { '/src/pages/e/+around.ts': async () => ({ around: async (_: unknown, next: () => Promise<Response>) => { await next(); return failing() } }) },
      endpoints: { '/src/pages/e/api.ts': async () => ({ GET: () => stream('around') }), '/src/pages/h/api.ts': async () => ({ GET: () => stream('handle') }) },
      hooks: { handle: async ({ request, resolve }: { request: Request; resolve: () => Promise<Response> }) => { if (new URL(request.url).pathname === '/h/api') { await resolve(); return failing() } } },
    } as never,
  )
  await expect((await site.fetch(new Request('https://x.test/e/api'))).text()).rejects.toThrow()
  await expect((await site.fetch(new Request('https://x.test/h/api'))).text()).rejects.toThrow()
  await new Promise((r) => setTimeout(r, 0))
  expect(cancelled.sort()).toEqual(['around', 'handle'])
})

test("review: a HEAD request to an endpoint whose hook answers with its own stream cancels that stream", async () => {
  let stopped = false
  const site = createHandler(
    { '/src/pages/index.tscl': async () => ({ render: () => 'x' }) },
    {
      arounds: { '/src/pages/s/+around.ts': async () => ({ around: () => new Response(new ReadableStream({ pull(c) { c.enqueue(new TextEncoder().encode(':')) }, cancel() { stopped = true } })) }) },
      endpoints: { '/src/pages/s/api.ts': async () => ({ GET: () => new Response('x') }) },
    },
  )
  const r = await site.fetch(new Request('https://x.test/s/api', { method: 'HEAD' }))
  expect(r.body).toBe(null)
  await new Promise((r) => setTimeout(r, 0))
  expect(stopped).toBe(true)
})
