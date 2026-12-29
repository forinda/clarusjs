// #95: src/pages/**/*.ts endpoints (GET, POST, …) served by the same handler, with cross-site writes refused.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { defineHandler } from '../../src/server/endpoint.ts'

const h = createHandler(
  { '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }) },
  {
    endpoints: {
      '/src/pages/api/items.ts': async () => ({
        GET: ({ request, cookies, locals }: any) => Response.json({ q: new URL(request.url).searchParams.get('q'), session: cookies.get('session') ?? null, user: locals.user ?? null }),
        POST: async ({ request, cookies }: any) => { cookies.set('saved', '1'); return Response.json({ got: await request.json() }, { status: 201 }) },
      }),
      '/src/pages/api/items/[id].ts': async () => ({ DELETE: ({ params }: any) => new Response(null, { status: 204, headers: { 'x-id': params.id } }) }),
      '/src/pages/api/broken.ts': async () => ({ GET: () => 'not a response' }) as never,
      '/src/pages/api/helpers.ts': async () => ({ helper: () => 1 }) as never, // no method exported: not an endpoint
    },
    hooks: { handle: ({ locals }) => { (locals as { user?: string }).user = 'ada' } },
    site: { url: 'https://clarusjs.com' },
  },
)
const call = (path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, init))

test('GET: the handler gets the request, cookies and locals; its Response is the answer', async () => {
  const r = await call('/api/items?q=a', { headers: { cookie: 'session=7' } })
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ q: 'a', session: '7', user: 'ada' })
})

test('POST from the same origin: allowed, Set-Cookie on the answer', async () => {
  const r = await call('/api/items', { method: 'POST', headers: { origin: 'https://x.test', 'content-type': 'application/json' }, body: '{"a":1}' })
  expect(r.status).toBe(201)
  expect(await r.json()).toEqual({ got: { a: 1 } })
  expect(r.headers.get('set-cookie')).toContain('saved=1')
})

test('route params; HEAD falls back to GET; a method not exported is 405 with Allow', async () => {
  expect((await call('/api/items/42', { method: 'DELETE', headers: { origin: 'https://x.test' } })).headers.get('x-id')).toBe('42')
  const head = await call('/api/items', { method: 'HEAD' })
  expect(head.status).toBe(200)
  expect(await head.text()).toBe('')
  const put = await call('/api/items', { method: 'PUT', headers: { origin: 'https://x.test' } })
  expect(put.status).toBe(405)
  expect(put.headers.get('allow')).toBe('GET, HEAD, OPTIONS, POST')
})

test('CSRF: a cross-site write is refused (Origin or Sec-Fetch-Site); the site URL counts as same-origin (behind a proxy)', async () => {
  expect((await call('/api/items', { method: 'POST', headers: { origin: 'https://evil.test' }, body: '{}' })).status).toBe(403)
  expect((await call('/api/items', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' }, body: '{}' })).status).toBe(403)
  expect((await call('/api/items/1', { method: 'DELETE', headers: { origin: 'https://evil.test' } })).status).toBe(403)
  // Behind a proxy the request URL can be http://localhost:3000 while the browser is on the public site.
  const proxied = await h.fetch(new Request('http://localhost:3000/api/items', { method: 'POST', headers: { origin: 'https://clarusjs.com', 'content-type': 'application/json' }, body: '{}' }))
  expect(proxied.status).toBe(201)
  // No Origin (curl, a server): allowed; reads are never checked.
  expect((await call('/api/items', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status).toBe(201)
  expect((await call('/api/items', { headers: { origin: 'https://evil.test' } })).status).toBe(200)
})

test('a handler that returns something else is a 500; a module without methods is no endpoint (404)', async () => {
  expect((await call('/api/broken')).status).toBe(500)
  expect((await call('/api/helpers')).status).toBe(404)
})

test('#1595: a module the build found exports no method (helpers) is not a server route', () => {
  const site = createHandler({}, { endpoints: { '/src/pages/api/items.ts': async () => ({ GET: () => new Response() }), '/src/pages/api/helpers.ts': async () => ({}) as never }, helpers: ['/src/pages/api/helpers.ts'] })
  expect(site.serverRoutes).toEqual(['/api/items'])
})

test('endpoints are server routes (for preview, adapters and the manifest); pages still answer', async () => {
  expect(h.serverRoutes).toEqual(expect.arrayContaining(['/api/items', '/api/items/[id]']))
  expect(h.isServerPath('/api/items/9')).toBe(true)
  expect(await (await call('/')).text()).toContain('<h1>home</h1>')
})

test('review: a write without Origin is checked by Referer, and refused when it carries cookies and neither header', async () => {
  const post = (headers: Record<string, string>) => call('/api/items', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' })
  expect((await post({ referer: 'https://evil.test/page' })).status).toBe(403)
  expect((await post({ origin: 'null', referer: 'https://x.test/page' })).status).toBe(403) // a sandboxed frame
  expect((await post({ referer: 'https://x.test/somewhere' })).status).toBe(201)
  expect((await post({ cookie: 'session=1' })).status).toBe(403) // a browser acting for the visitor, unidentified
  expect((await post({})).status).toBe(201) // no cookies: a server or a script, nothing of the visitor's to abuse
})

test('#1892: Origin null is this site only when the browser says same-origin (a page sent with Referrer-Policy: no-referrer)', async () => {
  const post = (headers: Record<string, string>) => call('/api/items', { method: 'POST', headers: { 'content-type': 'application/json', cookie: 'session=1', ...headers }, body: '{}' })
  expect((await post({ origin: 'null', 'sec-fetch-site': 'same-origin' })).status).toBe(201)
  expect((await post({ origin: 'null', 'sec-fetch-site': 'cross-site' })).status).toBe(403) // a sandboxed frame, a data: page
  expect((await post({ origin: 'null', 'sec-fetch-site': 'same-site' })).status).toBe(403) // a sibling subdomain
  expect((await post({ origin: 'null', 'sec-fetch-site': 'none' })).status).toBe(403)
  expect((await post({ origin: 'null' })).status).toBe(403) // a browser that doesn't say
})

test('review: a malformed escape in an endpoint path is a 404, not a crash', async () => {
  expect((await call('/api/items/%E0%A4%A')).status).toBe(404)
})

test('#896·10: csrf.trustedOrigins lets those origins write; an endpoint exporting csrf = false (a webhook) takes cross-site writes', async () => {
  const handler = createHandler({}, {
    csrf: { trustedOrigins: ['https://app.example.com'] },
    endpoints: {
      '/src/pages/api/items.ts': async () => ({ POST: () => new Response('ok') }),
      '/src/pages/api/hook.ts': async () => ({ csrf: false, POST: () => new Response('hooked') }),
    },
  })
  const post = (path: string, origin: string, site = 'cross-site') => handler.fetch(new Request(`http://x${path}`, { method: 'POST', headers: { origin, cookie: 'a=1', 'sec-fetch-site': site }, body: '' }))
  // As a browser sends it: another registrable domain says sec-fetch-site: cross-site
  expect((await post('/api/items', 'https://app.example.com')).status).toBe(200)
  expect((await post('/api/items', 'https://app.example.com', 'same-site')).status).toBe(200)
  expect((await post('/api/items', 'null')).status).toBe(403)
  expect((await post('/api/items', 'https://app.example.com.evil.test')).status).toBe(403)
  expect((await post('/api/items', 'https://evil.test')).status).toBe(403)
  const hook = await post('/api/hook', 'https://evil.test')
  expect([hook.status, await hook.text()]).toEqual([200, 'hooked'])
})

test('#896·10: a trusted origin that is not an origin (a path, not a URL) is an error when the server starts', () => {
  for (const bad of ['app.example.com', 'https://app.example.com/path', '*.example.com']) {
    expect(() => createHandler({}, { csrf: { trustedOrigins: [bad] } }), bad).toThrow(/csrf\.trustedOrigins/)
  }
  expect(() => createHandler({}, { csrf: { trustedOrigins: ['https://app.example.com', 'http://localhost:5173/'] } })).not.toThrow()
})

// #896·12: `fallback` answers the methods an endpoint doesn't export (a proxy, an MCP endpoint, a method-agnostic
// webhook), instead of 405. HEAD still goes to GET first; a write through it is still checked for another site.
const fb = createHandler(
  { '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }) },
  {
    endpoints: {
      '/src/pages/api/any.ts': async () => ({ fallback: ({ request }: any) => new Response(request.method) }),
      '/src/pages/api/mixed.ts': async () => ({ GET: () => new Response('get'), fallback: ({ request }: any) => new Response(`fallback ${request.method}`) }),
    },
  },
)
const fbCall = (path: string, init: RequestInit = {}) => fb.fetch(new Request(`https://x.test${path}`, init))

test('#896: fallback answers every method an endpoint doesn\'t export; HEAD goes to GET first', async () => {
  expect(await (await fbCall('/api/any')).text()).toBe('GET')
  expect(await (await fbCall('/api/any', { method: 'PUT', headers: { origin: 'https://x.test' } })).text()).toBe('PUT')
  expect(await (await fbCall('/api/any', { method: 'OPTIONS' })).text()).toBe('OPTIONS')
  expect((await fbCall('/api/any', { method: 'HEAD' })).status).toBe(200)
  expect(await (await fbCall('/api/mixed')).text()).toBe('get')
  expect(await (await fbCall('/api/mixed', { method: 'DELETE', headers: { origin: 'https://x.test' } })).text()).toBe('fallback DELETE')
  const head = await fbCall('/api/mixed', { method: 'HEAD' })
  expect([head.status, await head.text()]).toEqual([200, '']) // GET's, with no body
})

test('#896: a write through fallback from another site is refused, as any write is', async () => {
  const r = await fbCall('/api/any', { method: 'POST', headers: { origin: 'https://evil.test' } })
  expect(r.status).toBe(403)
})

test('#896 review: a write through fallback is checked whatever the method (one the server has no name for too)', async () => {
  for (const method of ['PROPFIND', 'MKCOL', 'PURGE']) {
    expect((await fbCall('/api/any', { method, headers: { origin: 'https://evil.test' } })).status).toBe(403)
    expect(await (await fbCall('/api/any', { method, headers: { origin: 'https://x.test' } })).text()).toBe(method)
  }
})

test('#896 review: fallback\'s own body limit is the one the host is told', async () => {
  const h = createHandler({}, { endpoints: { '/src/pages/api/up.ts': async () => ({ fallback: defineHandler({ bodyLimit: 10 }, () => null) }) } })
  expect(await h.routeBodyLimit('https://x.test/api/up', 'PUT')).toBe(10)
})

test('#1923: OPTIONS on an endpoint without its own handler is 204 with the methods it answers', async () => {
  const r = await call('/api/items', { method: 'OPTIONS' })
  expect([r.status, r.headers.get('allow')]).toEqual([204, 'GET, HEAD, OPTIONS, POST'])
})
