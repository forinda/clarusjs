// #772, #848 P4: error(status) answers with the site's page for that status (src/pages/<status>.tscl) at that
// status, rendered for this visitor, or plain text. #1531: a page's load() serves its own HTML at a status with
// ctx.status(). Both are for 'server' routes.
import { expect, test } from 'vitest'
import { createHandler, error } from '../../src/server/handler.ts'

type Opts = Parameters<typeof createHandler>[1]
const page = (html: string | ((p: any) => string)) => async () => ({ render: typeof html === 'string' ? () => html : html })
const app = (extra: Partial<NonNullable<Opts>> = {}, pages: Record<string, ReturnType<typeof page>> = {}) => createHandler(
  {
    '/src/pages/admin/index.tscl': page('<h1>admin</h1>'),
    '/src/pages/gone.tscl': page('<h1>gone</h1>'),
    '/src/pages/missing.tscl': page('<h1>no such thing</h1>'),
    '/src/pages/403.tscl': page((p) => `<h1>forbidden</h1><p>signed in as ${p.user ?? 'nobody'}</p><a href="x">x</a>`),
    ...pages,
  },
  {
    modes: { '/*': 'server' },
    data: {
      '/src/pages/403.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }),
      '/src/pages/gone.load.ts': async () => ({ load: () => error(410) }),
      '/src/pages/missing.load.ts': async () => ({ load: (ctx: any) => { ctx.status(404); return {} } }),
    },
    guards: { '/src/pages/admin/+guard.ts': async () => ({ guard: ({ locals }: any) => (locals.user === 'admin' ? undefined : error(403)) }) },
    hooks: { handle: ({ cookies, locals }) => { locals.user = cookies.get('user') } },
    ...extra,
  },
)
const call = (h: { fetch(r: Request): Promise<Response> }, path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, init))
const quiet = <T>(run: () => Promise<T>) => { const log = console.error; console.error = () => {}; return run().finally(() => { console.error = log }) }

test('error(status) is a plain-text Response at that status; anything but 400-599 is refused', async () => {
  const res = error(403)
  expect(res).toBeInstanceOf(Response)
  expect([res.status, await res.text(), res.headers.get('content-type')]).toEqual([403, 'Forbidden', 'text/plain; charset=utf-8'])
  expect(await error(499).text()).toBe('Error 499')
  for (const bad of [200, 302, 399, 600, 403.5, NaN]) expect(() => error(bad as never)).toThrow(`error(${bad}): the status must be a whole number from 400 to 599`)
})

test("a guard's error(403) answers with the 403 page, rendered for this visitor, at 403", async () => {
  const res = await call(app(), '/admin', { headers: { cookie: 'user=ada' } })
  expect(res.status).toBe(403)
  const html = await res.text()
  expect(html).toContain('<h1>forbidden</h1><p>signed in as ada</p>')
  expect(html).toContain('href="/x"') // links resolved from the site root, as for the 404 page
  expect(res.headers.get('cache-control')).toBe('private, no-store')
  expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
  expect((await call(app(), '/admin', { headers: { cookie: 'user=admin' } })).status).toBe(200)
})

test('without a page for the status, error() answers with plain text; HEAD without a body', async () => {
  const res = await call(app(), '/gone')
  expect([res.status, await res.text()]).toEqual([410, 'Gone'])
  const head = await call(app(), '/admin', { method: 'HEAD' })
  expect([head.status, await head.text()]).toEqual([403, ''])
  const plainHead = await call(app(), '/gone', { method: 'HEAD' })
  expect([plainHead.status, await plainHead.text()]).toEqual([410, ''])
})

test("a load()'s error(status) renders the page for it too", async () => {
  const h = app({}, { '/src/pages/410.tscl': page('<h1>it went</h1>') })
  const res = await call(h, '/gone')
  expect([res.status, await res.text()]).toEqual([410, expect.stringContaining('<h1>it went</h1>')])
})

test("handle()'s error(status) answers with the page for it, with the locals handle() set", async () => {
  const h = app({ hooks: { handle: ({ locals }) => { locals.user = 'bob'; return error(403) } } })
  const res = await call(h, '/gone')
  expect([res.status, await res.text()]).toEqual([403, expect.stringContaining('signed in as bob')])
  expect(res.headers.get('cache-control')).toBe('private, no-store')
})

test('data and fragment requests, and endpoints, get the plain answer: a navigator then loads the page', async () => {
  const h = app({ fragments: true, endpoints: { '/src/pages/admin/api.ts': async () => ({ GET: () => Response.json({}) }) } })
  for (const path of ['/admin/index.frag.html', '/admin/api']) {
    const res = await call(h, path)
    expect([path, res.status, await res.text()]).toEqual([path, 403, 'Forbidden'])
  }
})

test('the status page itself answering error() gets the plain answer, not a loop', async () => {
  const h = app({ data: { '/src/pages/403.load.ts': async () => ({ load: () => error(403) }), '/src/pages/gone.load.ts': async () => ({ load: () => error(403) }) } })
  const res = await call(h, '/gone')
  expect([res.status, await res.text()]).toEqual([403, 'Forbidden'])
})

test("ctx.status(404) serves the page's own HTML at 404, page and fragment", async () => {
  const h = app({ fragments: true })
  const res = await call(h, '/missing')
  expect([res.status, await res.text()]).toEqual([404, expect.stringContaining('<h1>no such thing</h1>')])
  const frag = await call(h, '/missing/index.frag.html')
  expect([frag.status, await frag.text()]).toEqual([404, expect.stringContaining('<h1>no such thing</h1>')])
  expect((await call(h, '/missing', { method: 'HEAD' })).status).toBe(404)
})

test('ctx.status() takes 200 or 400-599', async () => {
  for (const code of [302, 204, 600]) {
    const h = app({ dev: true, data: { '/src/pages/missing.load.ts': async () => ({ load: (ctx: any) => { ctx.status(code); return {} } }) } })
    await expect(call(h, '/missing')).rejects.toThrow(`status(${code}): a page is served with 200 or an error status (400 to 599)`)
  }
})

test("ctx.status() is refused on a route built once ('static' or 'client'): its file is served with 200", async () => {
  for (const mode of ['static', 'client'] as const) {
    const h = app({ dev: true, modes: { '/*': 'server', '/missing': mode }, client: { '/missing': '/x.js' } })
    await expect(call(h, mode === 'client' ? '/missing/__data.json' : '/missing')).rejects.toThrow("/missing sets its status, but static and client routes are built once, as files a host serves with 200: make it 'server' (routes in vite.config.ts)")
  }
})

test('ctx.status() is refused in a component or layout loader: the page sets its status', async () => {
  const layout = (dev: boolean) => app({ dev, componentLoaders: { '/missing': ['/src/pages/+layout.load.ts'] }, componentData: { '/src/pages/+layout.load.ts': async () => ({ load: (ctx: any) => { ctx.status(404); return {} } }) } })
  await expect(call(layout(true), '/missing')).rejects.toThrow("src/pages/+layout.load.ts: load() failed: status() sets a page's status: call it in the page's own load()")
  await quiet(async () => expect((await call(layout(false), '/missing')).status).toBe(500))
})

test("handle() returning resolve()'s error answer: the status page's load() runs once", async () => {
  let runs = 0
  const h = app({
    hooks: { handle: async ({ resolve }) => await resolve() },
    data: { '/src/pages/403.load.ts': async () => ({ load: () => { runs++; return error(403) } }) },
  })
  const res = await call(h, '/admin')
  expect([res.status, await res.text(), runs]).toEqual([403, 'Forbidden', 1])
})

test('a status page whose load() calls status() with its own status is served', async () => {
  for (const code of [403, 404]) {
    const own = { data: { [`/src/pages/${code}.load.ts`]: async () => ({ load: (ctx: any) => { ctx.status(code); return {} } }) } }
    const res = await call(app(own, { [`/src/pages/${code}.tscl`]: page(`<h1>page ${code}</h1>`) }), code === 403 ? '/admin' : '/nowhere')
    expect([code, res.status, await res.text()]).toEqual([code, code, expect.stringContaining(`<h1>page ${code}</h1>`)])
  }
})

test("the status page keeps the error answer's own headers (WWW-Authenticate); the page's content type wins", async () => {
  const h = app({
    guards: { '/src/pages/admin/+guard.ts': async () => ({ guard: () => { const r = error(401); r.headers.set('www-authenticate', 'Basic realm="admin"'); return r } }) },
  }, { '/src/pages/401.tscl': page('<h1>sign in</h1>') })
  const res = await call(h, '/admin')
  expect([res.status, await res.text()]).toEqual([401, expect.stringContaining('<h1>sign in</h1>')])
  expect(res.headers.get('www-authenticate')).toBe('Basic realm="admin"')
  expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
})

test("an endpoint's error() stays plain when handle() returns it or resolve()'s", async () => {
  const endpoints = { '/src/pages/admin/api.ts': async () => ({ GET: () => Response.json({}) }) }
  for (const handle of [() => error(403), async ({ resolve }: any) => await resolve()]) {
    const res = await call(app({ endpoints, hooks: { handle } }), '/admin/api')
    expect([res.status, await res.text()]).toEqual([403, 'Forbidden'])
  }
})

test("HEAD for an endpoint its guard answers with error() gets no body, with or without handle()", async () => {
  const endpoints = { '/src/pages/admin/api.ts': async () => ({ GET: () => Response.json({}) }) }
  for (const hooks of [{}, { handle: async ({ resolve }: any) => await resolve() }]) {
    const res = await call(app({ endpoints, hooks }), '/admin/api', { method: 'HEAD' })
    expect([res.status, await res.text()]).toEqual([403, ''])
  }
})

// #1711 review: the status page a guard's error(403) shows gets the same platform as asking for it directly
test("#1711 review: the 403 page a guard's error(403) shows reads the request's platform", async () => {
  const h = app({ data: { '/src/pages/403.load.ts': async () => ({ load: ({ platform }: any) => ({ user: platform?.who }) }) } })
  const res = await h.fetch(new Request('https://x.test/admin'), { who: 'ada' } as never)
  expect([res.status, (await res.text()).includes('signed in as ada')]).toEqual([403, true])
})
