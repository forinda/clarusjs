// The 404 and 500 pages (and other status pages), rendered within a request the server has already answered: one
// without a load() of its own runs no folder guards, so a root guard that redirects signed-out visitors doesn't leave
// them plain text (#1296). One with its own load() runs them (#1297): its load() may count on them. If a guard
// answers, the request gets the plain answer instead.
import { expect, test } from 'vitest'
import { createHandler, error } from '../../src/server/handler.ts'

const app = (modes: Record<string, 'server' | 'static'>) => createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/login.tscl': async () => ({ render: () => '<h1>login</h1>' }),
    '/src/pages/secret.tscl': async () => ({ render: () => '<h1>secret</h1>' }),
    '/src/pages/404.tscl': async () => ({ render: () => '<h1>lost</h1>' }),
    '/src/pages/403.tscl': async () => ({ render: (p: any) => `<h1>forbidden</h1><p>${p.user}</p>` }),
    '/src/pages/500.tscl': async () => ({ render: (p: any) => `<h1>broken</h1><p>${p.user ?? 'nobody'}</p>` }),
    '/src/pages/boom.tscl': async () => ({ render: () => { throw new Error('boom') } }),
  },
  {
    modes,
    // The guard's locals still reach the error page.
    data: {
      '/src/pages/500.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }),
      '/src/pages/403.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }),
      '/src/pages/secret.load.ts': async () => ({ load: () => error(403) }),
    },
    guards: {
      '/src/pages/+guard.ts': async () => ({
        guard: ({ cookies, url, locals }: any) => {
          if (cookies.get('user')) locals.user = cookies.get('user')
          if (url.pathname === '/login' || url.pathname === '/boom') return
          if (!cookies.get('user')) return new Response(null, { status: 303, headers: { location: '/login' } })
          // A guard answering error(403) for the 403 page itself: the plain answer, not a loop.
          if (url.pathname === '/403' && cookies.get('user') === 'eve') return error(403)
        },
      }),
    },
  },
)
const call = (h: ReturnType<typeof app>, path: string, cookie = '', method = 'GET') => h.fetch(new Request(`https://x.test${path}`, { method, headers: cookie ? { cookie } : {} }))
const quiet = <T>(run: () => Promise<T>) => { const log = console.error; console.error = () => {}; return run().finally(() => { console.error = log }) }

for (const [name, modes] of [['server', { '/*': 'server' }], ['static 404 and 500', { '/*': 'server', '/404': 'static', '/500': 'static' }]] as const) {
  test(`${name}: a root guard doesn't stop the 404 page (no load()), signed out or in`, async () => {
    const h = app(modes)
    for (const cookie of ['', 'user=ada']) {
      const res = await call(h, '/nope', cookie)
      expect([res.status, await res.text()]).toEqual([404, expect.stringContaining('<h1>lost</h1>')])
      expect(res.headers.get('cache-control')).toBe('private, no-store')
    }
  })

  test(`${name}: the 500 page with its own load() runs the guards: signed out gets the plain 500`, async () => {
    const h = app(modes)
    const out = await quiet(() => call(h, '/boom'))
    expect([out.status, await out.text()]).toEqual([500, 'Internal Server Error'])
    expect(out.headers.get('location')).toBeNull()
    const head = await quiet(() => call(h, '/boom', '', 'HEAD'))
    expect([head.status, await head.text()]).toEqual([500, ''])
    const res = await quiet(() => call(h, '/boom', 'user=ada'))
    expect([res.status, await res.text()]).toEqual([500, expect.stringContaining('<h1>broken</h1><p>ada</p>')])
    expect(res.headers.get('cache-control')).toBe('private, no-store')
  })
}

test("error(403)'s page with its own load() runs the guards; one answering error(403) for it gives the plain 403", async () => {
  const h = app({ '/*': 'server' })
  const ada = await call(h, '/secret', 'user=ada')
  expect([ada.status, await ada.text()]).toEqual([403, expect.stringContaining('<h1>forbidden</h1><p>ada</p>')])
  const eve = await call(h, '/secret', 'user=eve')
  expect([eve.status, eve.headers.get('content-type'), await eve.text()]).toEqual([403, 'text/plain; charset=utf-8', 'Forbidden'])
  const head = await call(h, '/secret', 'user=eve', 'HEAD')
  expect([head.status, await head.text()]).toEqual([403, ''])
})

test('the guard still answers for the pages it covers, and for /404 and /500 visited directly', async () => {
  const h = app({ '/*': 'server' })
  expect((await call(h, '/')).status).toBe(303)
  expect((await call(h, '/404')).status).toBe(303)
  expect((await call(h, '/500')).status).toBe(303)
})
