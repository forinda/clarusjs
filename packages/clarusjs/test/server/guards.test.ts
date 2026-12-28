// #457: folder guards. src/pages/**/+guard.ts runs before the page's load() for every route under its folder (outer
// folders first); a Response is the answer, nothing goes on. Endpoints under the folder too.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const order: string[] = []
const h = createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/admin/index.tscl': async () => ({ render: (p: any) => `<h1>admin ${p.who}</h1>` }),
    '/src/pages/admin/sign-in.tscl': async () => ({ render: () => '<h1>sign in</h1>' }),
    '/src/pages/admin/users/[id].tscl': async () => ({ render: (p: any) => `<h1>user ${p.id}</h1>` }),
  },
  {
    modes: { '/admin/*': 'server' },
    data: { '/src/pages/admin/index.load.ts': async () => ({ load: ({ locals }: any) => { order.push('load'); return { who: locals.who } } }) },
    guards: {
      '/src/pages/admin/+guard.ts': async () => ({
        guard: ({ cookies, url, locals }: any) => {
          order.push('admin')
          if (url.pathname === '/admin/sign-in') return
          if (!cookies.get('user')) return new Response(null, { status: 303, headers: { location: '/admin/sign-in?next=' + encodeURIComponent(url.pathname) } })
          locals.who = cookies.get('user')
        },
      }),
      '/src/pages/admin/users/+guard.ts': async () => ({
        guard: ({ params, locals }: any) => { order.push('users'); if (params.id === '0') return new Response('no', { status: 403 }); locals.seen = true },
      }),
    },
    endpoints: { '/src/pages/admin/api.ts': async () => ({ GET: ({ locals }: any) => Response.json({ who: locals.who }) }) },
  },
)
const call = (path: string, cookie = '') => h.fetch(new Request(`https://x.test${path}`, { headers: cookie ? { cookie } : {} }))

test('a guard answers with its Response instead of the page: a redirect when signed out', async () => {
  const r = await call('/admin')
  expect(r.status).toBe(303)
  expect(r.headers.get('location')).toBe('/admin/sign-in?next=%2Fadmin')
})

test('returning nothing goes on; it runs before load() and can set locals', async () => {
  order.length = 0
  const r = await call('/admin', 'user=ada')
  expect(await r.text()).toContain('<h1>admin ada</h1>')
  expect(order).toEqual(['admin', 'load'])
})

test('outer folders\' guards first, then inner; any of them can answer', async () => {
  order.length = 0
  expect(await (await call('/admin/users/7', 'user=ada')).text()).toContain('<h1>user 7</h1>')
  expect(order).toEqual(['admin', 'users'])
  expect((await call('/admin/users/0', 'user=ada')).status).toBe(403)
  expect((await call('/admin/users/7')).status).toBe(303) // the outer guard answered first
})

test('routes outside the folder are not guarded; endpoints under it are', async () => {
  expect(await (await call('/')).text()).toContain('<h1>home</h1>')
  expect((await call('/admin/api')).status).toBe(303)
  expect(await (await call('/admin/api', 'user=ada')).json()).toEqual({ who: 'ada' })
})

test('a guard that throws is a located 500', async () => {
  const bad = createHandler({ '/src/pages/a/index.tscl': async () => ({ render: () => 'a' }) }, {
    guards: { '/src/pages/a/+guard.ts': async () => ({ guard: () => { throw new Error('boom') } }) },
  })
  const r = await bad.fetch(new Request('https://x.test/a'))
  expect(r.status).toBe(500)
})

// Guards fail closed: anything but a Response or nothing, or a guard that can't run per request, is an error (500).
const page = async () => ({ render: () => '<h1>secret page</h1>' })
const deny = async () => ({ guard: () => new Response('no', { status: 403 }) })
const quietly = async (run: () => Promise<Response>) => {
  const log = console.error
  const errors: unknown[] = []
  console.error = (...args: unknown[]) => { errors.push(args) }
  try { return { response: await run(), errors: String(errors.flat().map((e) => (e as Error)?.message ?? e)) } } finally { console.error = log }
}

test('a page file beside a guarded folder is guarded by it: x.tscl is inside x/', async () => {
  const site = createHandler({ '/src/pages/billing.tscl': page, '/src/pages/billing/invoices.tscl': page }, {
    modes: { '/billing': 'server', '/billing/*': 'server' },
    guards: { '/src/pages/billing/+guard.ts': deny },
  })
  expect((await site.fetch(new Request('https://x.test/billing'))).status).toBe(403)
  expect((await site.fetch(new Request('https://x.test/billing/invoices'))).status).toBe(403)
})

test('a +guard.js guards like a +guard.ts', async () => {
  const site = createHandler({ '/src/pages/ops/index.tscl': page }, { modes: { '/ops': 'server' }, guards: { '/src/pages/ops/+guard.js': deny } })
  expect((await site.fetch(new Request('https://x.test/ops'))).status).toBe(403)
})

test.each([
  ['no guard export (a default export)', async () => ({ default: () => new Response('no', { status: 403 }) })],
  ['a guard returning false', async () => ({ guard: () => false })],
  ['a guard returning a string', async () => ({ guard: () => 'no' })],
])('%s is an error, not a pass', async (_, guard) => {
  const site = createHandler({ '/src/pages/ops/index.tscl': page }, { modes: { '/ops': 'server' }, guards: { '/src/pages/ops/+guard.ts': guard as never } })
  const { response } = await quietly(() => site.fetch(new Request('https://x.test/ops')))
  expect(response.status).toBe(500)
  expect(await response.text()).not.toContain('secret page')
})

test('a guard over a static route (built once, served as a file) is an error naming the route', async () => {
  const site = createHandler({ '/src/pages/stat/index.tscl': page }, { guards: { '/src/pages/stat/+guard.ts': async () => ({ guard: () => {} }) } })
  const { response, errors } = await quietly(() => site.fetch(new Request('https://x.test/stat')))
  expect(response.status).toBe(500)
  expect(errors).toMatch(/\/stat.*'server'/)
})

// #1545: a guarded client route's markup (shell, page module) stays public; its __data.json is answered per request,
// through its guards and load(), and is private to the visitor.
test('a guarded client route: the shell is public, its data runs the guards and load() per request, privately', async () => {
  const ran: string[] = []
  const site = createHandler({ '/src/pages/app/[id].tscl': async () => ({ render: (p: any) => `<h1>${p.who ?? 'shell'}</h1>` }) }, {
    modes: { '/app/*': 'client' },
    client: { '/app/[id]': '/app.js' },
    data: { '/src/pages/app/[id].load.ts': async () => ({ entries: () => [{ id: '1' }], load: ({ cookies, params }: any) => { ran.push('load'); return { who: `${cookies.get('user')} ${params.id}` } } }) },
    guards: { '/src/pages/app/+guard.ts': async () => ({ guard: ({ cookies, url }: any) => { ran.push(`guard ${url.pathname}`); if (!cookies.get('user')) return new Response(null, { status: 303, headers: { location: '/login' } }) } }) },
  })
  const shell = await site.fetch(new Request('https://x.test/app/1'))
  expect(shell.status).toBe(200)
  expect(await shell.text()).toContain('id="cl-routes"')
  expect(ran).toEqual([]) // nothing about a visitor in a file served to everyone
  const out = await site.fetch(new Request('https://x.test/app/1/__data.json'))
  expect([out.status, out.headers.get('location')]).toEqual([303, '/login'])
  const ok = await site.fetch(new Request('https://x.test/app/1/__data.json', { headers: { cookie: 'user=ada' } }))
  expect(await ok.json()).toEqual([null, { id: '1', who: 'ada 1' }])
  expect(ok.headers.get('cache-control')).toBe('private, no-store')
  expect(ran).toEqual(['guard /app/1', 'guard /app/1', 'load'])
  // What a host sends to the handler, and what the build writes.
  expect(site.serverRoutes).toContain('/app/[id]/__data.json')
  expect([site.isServerPath('/app/1/__data.json'), site.isServerPath('/app/1')]).toEqual([true, false])
  expect(await site.paths()).toEqual(['/app/1'])
})

test('a root guard over a static page names itself and says what to do', async () => {
  const site = createHandler({ '/src/pages/index.tscl': page }, { guards: { '/src/pages/+guard.ts': async () => ({ guard: () => {} }) } })
  const { errors } = await quietly(() => site.fetch(new Request('https://x.test/')))
  expect(errors).toContain("src/pages/+guard.ts: a guard runs per request, on 'server' routes and on a 'client' route's data; / is built once (a public file): make it 'server' or 'client', or move the guard into the folder it protects")
})

test('#1613: a guard and a server page\'s load() get what the host passed as platform', async () => {
  const seen: unknown[] = []
  const app = createHandler({ '/src/pages/a/index.tscl': async () => ({ render: (p: { n: unknown }) => `<p>${p.n}</p>` }) }, {
    modes: { '/a': 'server' },
    guards: { '/src/pages/a/+guard.ts': async () => ({ guard: ({ platform }: { platform?: { env: { N: number } } }) => { seen.push(platform?.env.N) } }) },
    data: { '/src/pages/a/index.load.ts': async () => ({ load: ({ platform }: { platform?: { env: { N: number } } }) => ({ n: platform?.env.N }) }) },
  } as never)
  const r = await app.fetch(new Request('https://x.test/a'), { env: { N: 7 } } as never)
  expect(await r.text()).toContain('<p>7</p>')
  expect(seen).toEqual([7])
})
