// #872 P5: `fetch` on a load(), guard or endpoint context: a same-origin URL goes through this handler in process,
// with handle(), guards and the visitor's cookies, and a write passes the cross-site check (it comes from the site
// itself). Any other URL is the global fetch. A request that keeps fetching itself is stopped.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const page = { render: (p: Record<string, unknown> = {}) => `<p>${JSON.stringify(p)}</p>` }
const h = createHandler(
  { '/src/pages/account.tscl': async () => page },
  {
    modes: { '/account': 'server' },
    data: { '/src/pages/account.load.ts': async () => ({ load: (async ({ fetch }: any) => {
      const me = await (await fetch('/api/me')).json()
      const saved = await fetch('/api/notes', { method: 'POST', body: 'hi' })
      return { me, saved: saved.status }
    }) as never }) },
    endpoints: {
      '/src/pages/api/me.ts': async () => ({ GET: ({ cookies, locals }: any) => Response.json({ session: cookies.get('session') ?? null, user: locals.user ?? null }) }),
      '/src/pages/api/notes.ts': async () => ({ POST: async ({ request }: any) => new Response(await request.text(), { status: 201 }) }),
      '/src/pages/api/loop.ts': async () => ({ GET: ({ fetch }: any) => fetch('/api/loop') }),
      '/src/pages/api/out.ts': async () => ({ GET: ({ fetch }: any) => fetch('https://other.test/x') }),
    },
    hooks: { handle: ({ cookies, locals }) => { (locals as { user?: string }).user = cookies.get('session') ? 'ada' : undefined } },
  },
)
const body = async (r: Response) => JSON.parse(/<p>(.*)<\/p>/.exec(await r.text())![1]!)

afterEach(() => vi.restoreAllMocks())

test('#872: a same-origin fetch runs in process, through handle(), with the visitor\'s cookies; a write passes the cross-site check', async () => {
  const outside = vi.spyOn(globalThis, 'fetch')
  const r = await h.fetch(new Request('https://x.test/account', { headers: { cookie: 'session=7', 'sec-fetch-site': 'same-origin' } }))
  expect(await body(r)).toEqual({ me: { session: '7', user: 'ada' }, saved: 201 })
  expect(outside).not.toHaveBeenCalled()
})

test('#872: another origin goes to the global fetch', async () => {
  const outside = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('from outside'))
  const r = await h.fetch(new Request('https://x.test/api/out'))
  expect(await r.text()).toBe('from outside')
  expect(String((outside.mock.calls[0]![0] as Request).url)).toBe('https://other.test/x')
})

test('#872: an endpoint that keeps fetching itself is stopped, not run until memory runs out', async () => {
  const r = await h.fetch(new Request('https://x.test/api/loop'))
  expect(r.status).toBe(500)
})

// Security review of #872 P5.
const r2 = createHandler(
  {
    '/src/pages/account.tscl': async () => page,
    '/src/pages/about.tscl': async () => page,
    '/src/pages/404.tscl': async () => page,
  },
  {
    modes: { '/account': 'server', '/404': 'server' },
    data: {
      '/src/pages/account.load.ts': async () => ({ load: (async ({ fetch }: any) => ({ saved: (await fetch('/api/notes', { method: 'POST', body: 'x' })).status })) as never }),
      '/src/pages/about.load.ts': async () => ({ load: (async ({ fetch }: any) => ({ me: await (await fetch('/api/me')).json() })) as never }),
      // a 404 page whose load() asks for a path that isn't there: its own 404 page again
      '/src/pages/404.load.ts': async () => ({ load: (async ({ fetch }: any) => ({ again: (await fetch('/still-missing')).status })) as never }),
    },
    endpoints: {
      '/src/pages/api/me.ts': async () => ({ GET: ({ cookies }: any) => Response.json({ session: cookies.get('session') ?? null }) }),
      '/src/pages/api/notes.ts': async () => ({ POST: () => new Response(null, { status: 201 }) }),
    },
  },
)

test('#872 review: a 404 page whose load() fetches a missing path stops, ten deep, rather than looping', async () => {
  const r = await Promise.race([r2.fetch(new Request('https://x.test/missing')), new Promise<'hung'>((done) => setTimeout(() => done('hung'), 5000))])
  expect(r).not.toBe('hung')
}, 10_000)

test('#872 review: a request another site sent can\'t launder a write: the inner fetch keeps its Origin and Sec-Fetch-Site', async () => {
  const cross = await r2.fetch(new Request('https://x.test/account', { headers: { cookie: 'session=7', 'sec-fetch-site': 'cross-site' } }))
  expect(await body(cross)).toEqual({ saved: 403 })
  const own = await r2.fetch(new Request('https://x.test/account', { headers: { cookie: 'session=7', 'sec-fetch-site': 'same-origin' } }))
  expect(await body(own)).toEqual({ saved: 201 })
})

test('#872 review: a page built once (static) fetches without the visitor\'s cookies, as the build does', async () => {
  const r = await r2.fetch(new Request('https://x.test/about', { headers: { cookie: 'session=7' } }))
  expect(await body(r)).toEqual({ me: { session: null } })
})

test('#872 review: a request with the visitor\'s cookies but nothing saying where it came from can\'t write through fetch', async () => {
  const r = await r2.fetch(new Request('https://x.test/account', { headers: { cookie: 'session=7' } }))
  expect(await body(r)).toEqual({ saved: 403 })
  // without cookies (a script, a server), nothing of a visitor's to abuse: allowed, as for any write
  expect(await body(await r2.fetch(new Request('https://x.test/account')))).toEqual({ saved: 201 })
})

test('#872 review: browser-sent Basic auth with nothing saying where the request came from can\'t write through fetch; Bearer can', async () => {
  const basic = await r2.fetch(new Request('https://x.test/account', { headers: { authorization: 'Basic YTpi' } }))
  expect(await body(basic)).toEqual({ saved: 403 })
  const bearer = await r2.fetch(new Request('https://x.test/account', { headers: { authorization: 'Bearer t0ken' } }))
  expect(await body(bearer)).toEqual({ saved: 201 })
})

test('#872 review: a sibling subdomain\'s request (same-site) with Basic auth can\'t write through fetch either', async () => {
  const r = await r2.fetch(new Request('https://x.test/account', { headers: { authorization: 'Basic YTpi', 'sec-fetch-site': 'same-site' } }))
  expect(await body(r)).toEqual({ saved: 403 })
})
