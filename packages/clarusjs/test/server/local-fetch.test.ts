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
let notFoundRuns = 0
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
      '/src/pages/404.load.ts': async () => ({ load: (async ({ fetch }: any) => ({ run: ++notFoundRuns, again: (await fetch('/still-missing')).status })) as never }),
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
  // the boundary, not only an end: the outer request's 404 and ten inner ones, the depth carried through each
  expect(notFoundRuns).toBe(11)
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

// #1846 review: the context's fetch keeps fetch's contract.
let runs = 0
const r3 = createHandler({}, {
  endpoints: {
    '/src/pages/api/me.ts': async () => ({ GET: ({ cookies }: any) => Response.json({ session: cookies.get('session') ?? null }) }),
    '/src/pages/api/old.ts': async () => ({ GET: () => new Response(null, { status: 302, headers: { location: '/api/me' } }) }),
    '/src/pages/api/round.ts': async () => ({ GET: () => new Response(null, { status: 302, headers: { location: '/api/round' } }) }),
    '/src/pages/api/slow.ts': async () => ({ GET: () => new Promise<Response>(() => {}) }),
    '/src/pages/api/chain.ts': async () => ({ GET: ({ fetch, url }: any) => {
      runs++
      const n = Number(url.searchParams.get('n'))
      return n === 0 ? new Response('end') : fetch(`/api/chain?n=${n - 1}`)
    } }),
    '/src/pages/api/probe.ts': async () => ({ GET: async ({ fetch, url }: any) => {
      const run = async (f: () => Promise<Response>) => { try { const r = await f(); return { status: r.status, body: await r.text() } } catch (e) { return { rejected: (e as Error).name } } }
      const c = new AbortController()
      const cases: Record<string, () => Promise<Response>> = {
        bad: () => { try { return fetch('http://[') } catch { return Promise.resolve(new Response('threw at once')) } },
        omit: () => fetch('/api/me', { credentials: 'omit' }),
        follow: () => fetch('/api/old'),
        manual: () => fetch('/api/old', { redirect: 'manual' }),
        error: () => fetch('/api/old', { redirect: 'error' }),
        loop: () => fetch('/api/round'),
        abort: () => { const p = fetch('/api/slow', { signal: c.signal }); c.abort(); return p },
      }
      return Response.json(await run(cases[url.searchParams.get('case')!]!))
    } }),
  },
})
const probe = async (name: string) => (await r3.fetch(new Request(`https://x.test/api/probe?case=${name}`, { headers: { cookie: 'session=7', 'sec-fetch-site': 'same-origin' } }))).json()

test('#1846 review: a URL that can\'t be a Request rejects, as fetch does, rather than throwing at once', async () => {
  expect(await probe('bad')).toEqual({ rejected: 'TypeError' })
})

test('#1846 review: credentials: \'omit\' sends none of the visitor\'s', async () => {
  expect(await probe('omit')).toEqual({ status: 200, body: '{"session":null}' })
})

test('#1846 review: redirects follow by default; manual returns the redirect; error rejects; a redirect loop rejects', async () => {
  expect(await probe('follow')).toEqual({ status: 200, body: '{"session":"7"}' })
  expect(await probe('manual')).toMatchObject({ status: 302 })
  expect(await probe('error')).toEqual({ rejected: 'TypeError' })
  expect(await probe('loop')).toEqual({ rejected: 'TypeError' })
})

test('#1846 review: an aborted signal rejects at once, even if the endpoint never answers', async () => {
  expect(await probe('abort')).toEqual({ rejected: 'AbortError' })
})

test('#1846 review: ten fetches deep is allowed; the eleventh fails', async () => {
  runs = 0
  expect(await (await r3.fetch(new Request('https://x.test/api/chain?n=10'))).text()).toBe('end')
  expect(runs).toBe(11)
  runs = 0
  expect((await r3.fetch(new Request('https://x.test/api/chain?n=11'))).status).toBe(500)
  expect(runs).toBe(11) // the eleventh fetch never ran its endpoint
})

const r4 = createHandler({}, {
  endpoints: {
    '/src/pages/api/away.ts': async () => ({ GET: () => new Response(null, { status: 302, headers: { location: 'https://other.test/landing' } }) }),
    '/src/pages/api/file.ts': async () => ({ GET: () => new Response(null, { status: 302, headers: { location: 'file:///etc/passwd' } }) }),
    '/src/pages/api/go.ts': async () => ({ GET: async ({ fetch, url }: any) => {
      try {
        const r = url.searchParams.get('as') === 'request'
          ? await fetch(new Request(new URL(`/api/${url.searchParams.get('to')}`, url), { headers: { authorization: 'Bearer mine', cookie: 'own=1' } }))
          : await fetch(`/api/${url.searchParams.get('to')}`, { headers: { authorization: 'Bearer mine', cookie: 'own=1', 'x-keep': 'y' } })
        return new Response(await r.text())
      } catch (e) { return new Response((e as Error).name) }
    } }),
  },
})

test('#1846 review: a redirect to another origin drops Authorization and Cookie, from init or a Request', async () => {
  const outside = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('landed'))
  for (const as of ['init', 'request']) {
    outside.mockClear()
    expect(await (await r4.fetch(new Request(`https://x.test/api/go?to=away&as=${as}`))).text()).toBe('landed')
    const sent = outside.mock.calls[0]![0] as Request
    expect(sent.url).toBe('https://other.test/landing')
    expect(sent.headers.get('authorization')).toBeNull()
    expect(sent.headers.get('cookie')).toBeNull()
  }
  expect((outside.mock.calls[0]![0] as Request).headers.get('x-keep')).toBeNull() // the Request case had none
})

test('#1846 review: a redirect to anything but http or https rejects', async () => {
  const outside = vi.spyOn(globalThis, 'fetch')
  expect(await (await r4.fetch(new Request('https://x.test/api/go?to=file'))).text()).toBe('TypeError')
  expect(outside).not.toHaveBeenCalled()
})

const r5 = createHandler({}, {
  endpoints: {
    '/src/pages/api/moved.ts': async () => ({ POST: () => new Response(null, { status: 307, headers: { location: '/api/echo' } }) }),
    '/src/pages/api/echo.ts': async () => ({ POST: async ({ request }: any) => new Response(`${request.method} ${await request.text()}`) }),
    '/src/pages/api/send.ts': async () => ({ GET: async ({ fetch, url }: any) => {
      try {
        const stream = url.searchParams.get('stream') === '1'
        const body = stream ? new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('payload')); c.close() } }) : 'payload'
        return new Response(await (await fetch('/api/moved', { method: 'POST', body, ...(stream ? { duplex: 'half' } : {}) })).text())
      } catch (e) { return new Response((e as Error).name) }
    } }),
  },
})

test('#1846 review: a 307 sends a body it can send again (a string), and rejects for a stream, as fetch does', async () => {
  expect(await (await r5.fetch(new Request('https://x.test/api/send'))).text()).toBe('POST payload')
  expect(await (await r5.fetch(new Request('https://x.test/api/send?stream=1'))).text()).toBe('TypeError')
})

test('#1846 review: an abort during the inner request\'s own handling (a handle hook) still rejects', async () => {
  const stop = new AbortController()
  const r6 = createHandler({}, {
    hooks: { handle: ({ request, resolve }: any) => {
      if (new URL(request.url).pathname !== '/api/hang') return resolve(request)
      stop.abort()
      return new Promise<Response>(() => {})
    } },
    endpoints: {
      '/src/pages/api/hang.ts': async () => ({ GET: () => new Response('never') }),
      '/src/pages/api/ask.ts': async () => ({ GET: async ({ fetch }: any) => {
        try { await fetch('/api/hang', { signal: stop.signal }); return new Response('answered') } catch (e) { return new Response((e as Error).name) }
      } }),
    },
  })
  const answer = await Promise.race([r6.fetch(new Request('https://x.test/api/ask')).then((r) => r.text()), new Promise((done) => setTimeout(() => done('hung'), 1000))])
  expect(answer).toBe('AbortError')
})

test('#872·8: the visitor leaving aborts the context fetch\'s inner request too, so its endpoint can stop', async () => {
  let innerAborted = false
  const leave = new AbortController()
  const r7 = createHandler({}, {
    endpoints: {
      '/src/pages/api/work.ts': async () => ({ GET: ({ request }: any) => new Promise<Response>(() => { request.signal.addEventListener('abort', () => { innerAborted = true }) }) }),
      '/src/pages/api/tool.ts': async () => ({ GET: async ({ fetch }: any) => {
        try { await fetch('/api/work'); return new Response('done') } catch (e) { return new Response((e as Error).name) }
      } }),
    },
  })
  const answer = r7.fetch(new Request('https://x.test/api/tool', { signal: leave.signal }))
  await new Promise((done) => setTimeout(done, 20))
  leave.abort()
  expect(await (await answer).text()).toBe('AbortError')
  expect(innerAborted).toBe(true)
})

test('#1974: under a base, an in-process fetch of a path under it (as templates write it) finds its route; a base-free one still does', async () => {
  const site = createHandler(
    { '/src/pages/p.tscl': async () => page },
    {
      base: '/docs/',
      modes: { '/p': 'server' },
      data: { '/src/pages/p.load.ts': async () => ({ load: (async ({ fetch }: any) => ({
        under: (await fetch('/docs/api/me')).status,
        plain: (await fetch('/api/me')).status,
      })) as never }) },
      endpoints: { '/src/pages/api/me.ts': async () => ({ GET: () => Response.json({ ok: true }) }) },
    } as never,
  )
  expect(await body(await site.fetch(new Request('https://x.test/p')))).toEqual({ under: 200, plain: 200 })
})
