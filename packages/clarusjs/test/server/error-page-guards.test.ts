// The 404 and 500 pages, rendered within a request the server has already answered, run no folder guards: a root
// guard that redirects signed-out visitors left them plain text.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const app = (modes: Record<string, 'server' | 'static'>) => createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/login.tscl': async () => ({ render: () => '<h1>login</h1>' }),
    '/src/pages/404.tscl': async () => ({ render: () => '<h1>lost</h1>' }),
    '/src/pages/500.tscl': async () => ({ render: (p: any) => `<h1>broken</h1><p>${p.user ?? 'nobody'}</p>` }),
    '/src/pages/boom.tscl': async () => ({ render: () => { throw new Error('boom') } }),
  },
  {
    modes,
    // The guard's locals still reach the error page.
    data: { '/src/pages/500.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }) },
    guards: {
      '/src/pages/+guard.ts': async () => ({
        guard: ({ cookies, url, locals }: any) => {
          if (cookies.get('user')) locals.user = cookies.get('user')
          if (url.pathname === '/login' || url.pathname === '/boom') return
          if (!cookies.get('user')) return new Response(null, { status: 303, headers: { location: '/login' } })
        },
      }),
    },
  },
)
const call = (h: ReturnType<typeof app>, path: string, cookie = '') => h.fetch(new Request(`https://x.test${path}`, { headers: cookie ? { cookie } : {} }))
const quiet = <T>(run: () => Promise<T>) => { const log = console.error; console.error = () => {}; return run().finally(() => { console.error = log }) }

for (const [name, modes] of [['server', { '/*': 'server' }], ['static 404 and 500', { '/*': 'server', '/404': 'static', '/500': 'static' }]] as const) {
  test(`${name}: a root guard doesn't stop the 404 page, signed out or in`, async () => {
    const h = app(modes)
    for (const cookie of ['', 'user=ada']) {
      const res = await call(h, '/nope', cookie)
      expect([res.status, await res.text()]).toEqual([404, expect.stringContaining('<h1>lost</h1>')])
      expect(res.headers.get('cache-control')).toBe('private, no-store')
    }
  })

  test(`${name}: a root guard doesn't stop the 500 page, signed out or in`, async () => {
    const h = app(modes)
    for (const [cookie, who] of [['', 'nobody'], ['user=ada', 'ada']]) {
      const res = await quiet(() => call(h, '/boom', cookie))
      expect([res.status, await res.text()]).toEqual([500, expect.stringContaining(`<h1>broken</h1><p>${who}</p>`)])
      expect(res.headers.get('cache-control')).toBe('private, no-store')
    }
  })
}

test('the guard still answers for the pages it covers, and for /404 visited directly', async () => {
  const h = app({ '/*': 'server' })
  expect((await call(h, '/')).status).toBe(303)
  expect((await call(h, '/404')).status).toBe(303)
})
