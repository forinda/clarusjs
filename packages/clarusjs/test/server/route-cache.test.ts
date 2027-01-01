// #2154: a server page's load() may declare its answer's Cache-Control with cache(), so a page that's the same for
// everybody can be cached by a CDN. Only for a request without credentials: one with a Cookie or an Authorization
// header stays private, no-store (unless the value is private itself). A public answer varies by Cookie; one that sets
// a cookie is never public (#1947).
import { expect, test } from 'vitest'
import { loaded } from '../../src/runtime/server.ts'
import { createHandler } from '../../src/server/handler.ts'

const page = (html: string) => async () => ({ render: () => html })
const app = (load: (ctx: any) => object, mode: 'server' | 'static' = 'server', extra: Record<string, unknown> = {}) => createHandler(
  { '/src/pages/terms.tscl': page('<h1>Terms</h1>'), '/src/pages/card.tscl': async () => ({ render: () => `<p>${JSON.stringify(loaded('src/components/card.tscl'))}</p>` }) },
  {
    modes: { '/terms': mode, '/card': 'server' },
    dev: true,
    data: { '/src/pages/terms.load.ts': async () => ({ load }) },
    componentLoaders: { '/card': ['/src/components/card.load.ts'] },
    componentData: { '/src/components/card.load.ts': async () => ({ load: (ctx: any) => { ctx.cache('public, max-age=60'); return {} } }) },
    ...extra,
  },
)
const call = (h: { fetch(r: Request): Promise<Response> }, path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, init))

test('#2154: cache() sets a server page\'s Cache-Control, with Vary: Cookie; HEAD gets the same', async () => {
  const h = app((ctx) => { ctx.cache('public, max-age=60, stale-while-revalidate=600'); return {} })
  for (const method of ['GET', 'HEAD']) {
    const res = await call(h, '/terms', { method })
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=60, stale-while-revalidate=600')
    expect(res.headers.get('vary')).toBe('Cookie, Authorization') // a cache keeps a credentialed request apart (review)
  }
  // without it: private, no-store, as every server page is
  expect((await call(app(() => ({})), '/terms')).headers.get('cache-control')).toBe('private, no-store')
})

test('#2154: a request with a Cookie or an Authorization header stays private, no-store; a private value applies', async () => {
  const h = app((ctx) => { ctx.cache('public, max-age=60'); return {} })
  for (const headers of [{ cookie: 'session=abc' }, { authorization: 'Bearer x' }] as Record<string, string>[]) {
    const res = await call(h, '/terms', { headers })
    expect(res.headers.get('cache-control'), JSON.stringify(headers)).toBe('private, no-store')
  }
  // only a whole-answer private or no-store counts as private (review): not an extension, nor private="Set-Cookie"
  for (const value of ['public, max-age=60, private-extension', 'public, private="Set-Cookie", max-age=60', 'public, no-store-ext']) {
    const res = await call(app((ctx) => { ctx.cache(value); return {} }), '/terms', { headers: { cookie: 'session=abc' } })
    expect(res.headers.get('cache-control'), value).toBe('private, no-store')
  }
  const mine = app((ctx) => { ctx.cache('private, max-age=30'); return {} })
  expect((await call(mine, '/terms', { headers: { cookie: 'session=abc' } })).headers.get('cache-control')).toBe('private, max-age=30')
})

test('#2154: an answer that sets a cookie is never public', async () => {
  const h = app((ctx) => { ctx.cache('public, max-age=60'); ctx.cookies.set('seen', '1'); return {} })
  const res = await call(h, '/terms')
  expect(res.headers.get('set-cookie')).toMatch(/^seen=1/)
  expect(res.headers.get('cache-control')).toBe('private, max-age=60')
})

test('#2154: cache() is refused where it can\'t apply: a static route, a component\'s loader, a value that isn\'t one', async () => {
  await expect(call(app((ctx) => { ctx.cache('public, max-age=60'); return {} }, 'static'), '/terms')).rejects.toThrow("/terms sets its Cache-Control with cache(), but static and client routes are built once, as files: their headers come from the headers option (vite.config.ts), or make it 'server'")
  await expect(call(app(() => ({})), '/card')).rejects.toThrow("cache() sets a page's Cache-Control: call it in the page's own load()")
  for (const bad of ['', 'public\r\nx-evil: 1', 42]) {
    await expect(call(app((ctx) => { ctx.cache(bad); return {} }), '/terms')).rejects.toThrow(`cache(${JSON.stringify(bad)}): a Cache-Control value, such as 'public, max-age=60'`)
  }
})

test('#2154: the page asked for as a fragment gets the same Cache-Control', async () => {
  const h = app((ctx) => { ctx.cache('public, max-age=60'); return {} }, 'server', { fragments: true })
  const res = await call(h, '/terms/index.frag.html')
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toBe('public, max-age=60')
  expect(res.headers.get('vary')).toMatch(/\bCookie\b/)
})

test('#2154: a guarded client route\'s data, loaded per request, carries cache()\'s value too', async () => {
  const h = createHandler(
    { '/src/pages/docs/index.tscl': page('<h1>Docs</h1>') },
    {
      modes: { '/docs': 'client' },
      data: { '/src/pages/docs/index.load.ts': async () => ({ load: (ctx: any) => { ctx.cache('public, max-age=60'); return {} } }) },
      guards: { '/src/pages/docs/+guard.ts': async () => ({ guard: () => undefined }) },
    },
  )
  const res = await call(h, '/docs/__data.json')
  expect(res.status).toBe(200)
  expect(res.headers.get('cache-control')).toBe('public, max-age=60')
  expect(res.headers.get('vary')).toBe('Cookie, Authorization')
})
