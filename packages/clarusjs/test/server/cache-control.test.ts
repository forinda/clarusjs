// Responses that depend on the visitor carry Cache-Control: private, no-store unless they set their own, so a shared
// cache (a CDN, a service worker's runtime cache) never serves one visitor's page to another.
import { expect, test } from 'vitest'
import { createHandler, redirect } from '../../src/server/handler.ts'

const h = createHandler(
  {
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/me.tscl': async () => ({ render: (p: any) => `<h1>me ${p.who}</h1>` }),
    '/src/pages/cached.tscl': async () => ({ render: () => '<h1>cached</h1>' }),
    '/src/pages/away.tscl': async () => ({ render: () => '<h1>away</h1>' }),
    '/src/pages/admin/index.tscl': async () => ({ render: () => '<h1>admin</h1>' }),
  },
  {
    fragments: true,
    modes: { '/me': 'server', '/cached': 'server', '/away': 'server', '/admin/*': 'server' },
    data: {
      '/src/pages/me.load.ts': async () => ({ load: ({ cookies }: any) => ({ who: cookies.get('user') ?? 'nobody' }) }),
      '/src/pages/cached.load.ts': async () => ({ load: () => new Response('<h1>cached</h1>', { headers: { 'cache-control': 'public, max-age=60' } }) }),
      '/src/pages/away.load.ts': async () => ({ load: () => redirect('/') }),
    },
    guards: {
      '/src/pages/admin/+guard.ts': async () => ({ guard: ({ cookies }: any) => (cookies.get('user') ? undefined : redirect('/')) }),
    },
    endpoints: {
      '/src/pages/api/public.ts': async () => ({ GET: () => Response.json({ ok: true }) }),
      '/src/pages/api/own.ts': async () => ({ GET: () => Response.json({ ok: true }, { headers: { 'cache-control': 'max-age=30' } }) }),
      '/src/pages/admin/api.ts': async () => ({ GET: () => Response.json({ ok: true }) }),
    },
    hooks: { handle: ({ request }) => (new URL(request.url).pathname === '/old' ? redirect('/me') : undefined) },
  },
)
const call = (path: string, headers: Record<string, string> = {}) => h.fetch(new Request(`https://x.test${path}`, { headers }))
const cc = async (path: string, headers?: Record<string, string>) => (await call(path, headers)).headers.get('cache-control')

test('a server route: the page and its fragment are private, no-store', async () => {
  const page = await call('/me', { cookie: 'user=ada' })
  expect(await page.text()).toContain('me ada')
  expect(page.headers.get('cache-control')).toBe('private, no-store')
  expect(await cc('/me/index.frag.html', { cookie: 'user=ada' })).toBe('private, no-store')
})

test('redirects from a guard, load() or handle() are private, no-store', async () => {
  const guard = await call('/admin')
  expect(guard.status).toBe(302)
  expect(guard.headers.get('cache-control')).toBe('private, no-store')
  expect(await cc('/admin/api')).toBe('private, no-store') // an endpoint's guard too
  expect(await cc('/away')).toBe('private, no-store')
  const early = await call('/old')
  expect(early.status).toBe(302)
  expect(early.headers.get('cache-control')).toBe('private, no-store')
})

test('a response that sets its own Cache-Control keeps it', async () => {
  expect(await cc('/cached', { cookie: 'user=ada' })).toBe('public, max-age=60')
  expect(await cc('/api/own', { cookie: 'user=ada' })).toBe('max-age=30')
})

test('endpoints: private only when the request carries a Cookie or Authorization header', async () => {
  expect(await cc('/api/public')).toBe(null)
  expect(await cc('/api/public', { cookie: 'user=ada' })).toBe('private, no-store')
  expect(await cc('/api/public', { authorization: 'Bearer t' })).toBe('private, no-store')
})

test('a page built once (not a server route) is unchanged', async () => {
  expect(await cc('/', { cookie: 'user=ada' })).toBe(null)
  expect(await cc('/index.frag.html')).toBe(null)
})

// #1947: a shared cache keeps Set-Cookie with what it caches, so one visitor's session would reach others.
test('an answer that sets a cookie is never cached publicly: public and s-maxage give way to private', async () => {
  const site = createHandler({}, {
    endpoints: {
      '/src/pages/api/login.ts': async () => ({
        GET: ({ cookies }: any) => { cookies.set('session', 's3cret'); return new Response('ok', { headers: { 'cache-control': 'public, max-age=60, s-maxage=600' } }) },
      }),
      '/src/pages/api/own.ts': async () => ({
        GET: () => new Response('ok', { headers: { 'cache-control': 'public, s-maxage=600', 'set-cookie': 'a=1' } }),
      }),
      '/src/pages/api/plain.ts': async () => ({ GET: () => new Response('ok', { headers: { 'cache-control': 'public, max-age=60' } }) }),
      '/src/pages/api/aged.ts': async () => ({ GET: () => new Response('ok', { headers: { 'cache-control': 'max-age=60', 'set-cookie': 'a=1' } }) }),
      '/src/pages/api/kept.ts': async () => ({ GET: () => new Response('ok', { headers: { 'cache-control': 'no-store', 'set-cookie': 'a=1' } }) }),
      '/src/pages/api/edge.ts': async () => ({
        GET: () => new Response('ok', { headers: { 'set-cookie': 'a=1', 'cdn-cache-control': 'max-age=600', 'surrogate-control': 'max-age=600', 'cloudflare-cdn-cache-control': 'max-age=600', 'vercel-cdn-cache-control': 'max-age=600', 'netlify-cdn-cache-control': 'public, max-age=600' } }),
      }),
      '/src/pages/api/edge-plain.ts': async () => ({ GET: () => new Response('ok', { headers: { 'cdn-cache-control': 'max-age=600' } }) }),
    },
  })
  const cc = async (path: string) => (await site.fetch(new Request(`http://x${path}`))).headers.get('cache-control')
  expect(await cc('/api/login')).toBe('private, max-age=60')
  expect(await cc('/api/own')).toBe('private')
  expect(await cc('/api/plain')).toBe('public, max-age=60') // no cookie set: the author's, as before
  expect(await cc('/api/aged')).toBe('private, max-age=60') // a shared cache stores max-age alone too
  expect(await cc('/api/kept')).toBe('no-store')
  // A CDN's own header overrides Cache-Control there: dropped with a cookie, kept without one
  const edge = (await site.fetch(new Request('http://x/api/edge'))).headers
  expect(edge.get('cache-control')).toBe('private, no-store')
  for (const h of ['cdn-cache-control', 'surrogate-control', 'cloudflare-cdn-cache-control', 'vercel-cdn-cache-control', 'netlify-cdn-cache-control']) expect(edge.get(h), h).toBe(null)
  expect((await site.fetch(new Request('http://x/api/edge-plain'))).headers.get('cdn-cache-control')).toBe('max-age=600')
})
