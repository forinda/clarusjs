// #93: cookies and locals in every load(), and an optional handle() (src/server.ts) run once per request.
import { describe, expect, test, vi } from 'vitest'
import { createHandler, redirect, type Handle } from '../../src/server/handler.ts'

const page = { render: (p: Record<string, unknown> = {}) => `<p>${JSON.stringify(p)}</p>` }
const make = (load: (c: any) => unknown, handle?: Handle, mode: 'server' | 'client' = 'server', dev = false) => createHandler(
  { '/src/pages/account.tscl': async () => page },
  { data: { '/src/pages/account.load.ts': async () => ({ load: load as never }) }, modes: { '/account': mode }, dev, ...(handle ? { hooks: { handle } } : {}) },
)
const get = (h: ReturnType<typeof make>, url = 'https://x.test/account', headers: Record<string, string> = {}) => h.fetch(new Request(url, { headers }))
const body = async (r: Response) => JSON.parse(/<p>(.*)<\/p>/.exec(await r.text())![1]!)

describe('cookies', () => {
  test('load() reads the request\'s cookies', async () => {
    const h = make(({ cookies }) => ({ theme: cookies.get('theme') ?? null, missing: cookies.get('nope') ?? null, all: cookies.getAll() }))
    const r = await get(h, undefined, { cookie: 'theme=dark; lang=en%20GB' })
    expect(await body(r)).toEqual({ theme: 'dark', missing: null, all: { theme: 'dark', lang: 'en GB' } })
  })

  test('set() adds a Set-Cookie: secure defaults (path /, HttpOnly, SameSite=Lax, Secure)', async () => {
    const h = make(({ cookies }) => { cookies.set('session', 'a b'); return {} })
    expect((await get(h)).headers.get('set-cookie')).toBe('session=a%20b; Path=/; HttpOnly; SameSite=Lax; Secure')
  })

  test('the dev server leaves Secure off (development over plain http); options override the defaults', async () => {
    const h = make(({ cookies }) => {
      cookies.set('a', '1')
      cookies.set('b', '2', { path: '/account', httpOnly: false, sameSite: 'strict', maxAge: 60, domain: 'x.test' })
      return {}
    }, undefined, 'server', true)
    const set = (await get(h, 'http://localhost:5173/account')).headers.getSetCookie()
    expect(set).toEqual(['a=1; Path=/; HttpOnly; SameSite=Lax', 'b=2; Path=/account; Domain=x.test; Max-Age=60; SameSite=Strict'])
  })

  test('outside dev, Secure even when the request looks local (behind a proxy, production can be http://localhost)', async () => {
    const h = make(({ cookies }) => { cookies.set('a', '1'); return {} })
    expect((await get(h, 'http://localhost:3000/account')).headers.get('set-cookie')).toBe('a=1; Path=/; HttpOnly; SameSite=Lax; Secure')
  })

  test('delete() expires it; get() sees this request\'s own writes', async () => {
    const h = make(({ cookies }) => {
      cookies.set('fresh', 'yes')
      cookies.delete('old')
      return { fresh: cookies.get('fresh'), old: cookies.get('old') ?? null }
    })
    const r = await get(h, undefined, { cookie: 'old=1' })
    expect(await body(r)).toEqual({ fresh: 'yes', old: null })
    expect(r.headers.getSetCookie()).toContain('old=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0')
  })

  test('#896: partitioned adds Partitioned (and Secure, even in dev: browsers drop one without it); priority adds Priority', async () => {
    const h = make(({ cookies }) => {
      cookies.set('embed', '1', { partitioned: true, sameSite: 'none' })
      cookies.set('cart', '2', { priority: 'high' })
      return {}
    }, undefined, 'server', true)
    expect((await get(h, 'http://localhost:5173/account')).headers.getSetCookie()).toEqual([
      'embed=1; Path=/; HttpOnly; SameSite=None; Secure; Partitioned',
      'cart=2; Path=/; HttpOnly; SameSite=Lax; Priority=High',
    ])
  })

  test('#896: a partitioned cookie that isn\'t secure is refused, where the mistake is', async () => {
    const h = make(({ cookies }) => { cookies.set('embed', '1', { partitioned: true, secure: false }); return {} })
    expect((await get(h)).status).toBe(500)
  })

  test('#896: delete() takes the attributes a cookie was set with (a partitioned one is only removed by a Partitioned removal)', async () => {
    const h = make(({ cookies }) => { cookies.delete('embed', { partitioned: true, sameSite: 'none' }); return {} })
    expect((await get(h, undefined, { cookie: 'embed=1' })).headers.get('set-cookie')).toBe('embed=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0')
  })

  test('#896: delete() after set() in the same request removes it with the attributes set() gave it', async () => {
    const h = make(({ cookies }) => {
      cookies.set('pref', 'x', { path: '/account', httpOnly: false, sameSite: 'strict', partitioned: true, maxAge: 60 })
      cookies.delete('pref', { path: '/account' })
      return {}
    })
    expect((await get(h)).headers.getSetCookie()).toEqual(['pref=; Path=/account; SameSite=Strict; Secure; Partitioned; Max-Age=0'])
  })

  test('a name that isn\'t a cookie token is refused', async () => {
    const h = make(({ cookies }) => { cookies.set('bad name', 'x'); return {} })
    expect((await get(h)).status).toBe(500)
  })

  test.each([
    ['path', '/; Domain=other.test'],
    ['path', '/a b'],
    ['domain', 'x.test; SameSite=None'],
    ['domain', 'x.test,y.test'],
  ])('a %s that would add attributes (%s) is refused', async (key, value) => {
    const h = make(({ cookies }) => { cookies.set('a', '1', { [key]: value }); return {} })
    const r = await get(h)
    expect(r.status).toBe(500)
    expect(r.headers.get('set-cookie')).toBeNull()
  })

  test('#896: __Secure- and __Host- names are Secure even in dev; __Host- ones have Path=/ and no Domain', async () => {
    const h = make(({ cookies }) => { cookies.set('__Secure-a', '1'); cookies.set('__Host-b', '2'); return {} }, undefined, 'server', true)
    expect((await get(h)).headers.getSetCookie()).toEqual(['__Secure-a=1; Path=/; HttpOnly; SameSite=Lax; Secure', '__Host-b=2; Path=/; HttpOnly; SameSite=Lax; Secure'])
  })

  test.each([
    ['__Secure-a', { secure: false }],
    ['__Host-a', { secure: false }],
    ['__Host-a', { path: '/account' }],
    ['__Host-a', { domain: 'x.test' }],
    ['__host-a', { domain: 'x.test' }],
  ])('#896: %s with %o, which browsers drop, is refused', async (name, options) => {
    const h = make(({ cookies }) => { cookies.set(name, '1', options); return {} })
    const r = await get(h)
    expect(r.status).toBe(500)
    expect(r.headers.get('set-cookie')).toBeNull()
  })

  test('Set-Cookie goes on a redirect from load() too', async () => {
    const h = make(({ cookies, request }) => { cookies.set('seen', '1'); return new URL(request.url).searchParams.has('go') ? redirect('/home') : {} })
    const r = await get(h, 'https://x.test/account?go')
    expect(r.status).toBe(302)
    expect(r.headers.get('set-cookie')).toContain('seen=1')
    // (A client route's data is built once, so it can't use cookies: see 'static routes' below.)
  })
})

describe('handle() and locals', () => {
  test('handle() runs first and fills locals, which every load() gets', async () => {
    const h = make(({ locals }) => ({ user: locals.user ?? null }), ({ cookies, locals }) => { const id = cookies.get('session'); if (id) (locals as { user?: string }).user = `user-${id}` })
    expect(await body(await get(h, undefined, { cookie: 'session=7' }))).toEqual({ user: 'user-7' })
    expect(await body(await get(h))).toEqual({ user: null })
  })

  test('handle() returning a Response answers instead of the page (a sign-in redirect), with its cookies', async () => {
    let loaded = false
    const h = make(() => { loaded = true; return {} }, ({ cookies, request }) => {
      if (!cookies.get('session')) {
        cookies.set('next', new URL(request.url).pathname)
        return redirect('/login')
      }
    })
    const r = await get(h)
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('/login')
    expect(r.headers.get('set-cookie')).toContain('next=%2Faccount')
    expect(loaded).toBe(false)
  })

  test('a throwing handle() is a 500, not a crash', async () => {
    const h = make(() => ({}), () => { throw new Error('session store down') })
    expect((await get(h)).status).toBe(500)
  })
})

// #94
describe('static routes', () => {
  const staticHandler = (load: (c: any) => unknown, mode: 'static' | 'client' = 'static', dev = true) => createHandler(
    { '/src/pages/account.tscl': async () => page },
    { data: { '/src/pages/account.load.ts': async () => ({ load: load as never }) }, modes: { '/account': mode }, dev },
  )
  test('a static route\'s load() reading cookies is an error naming the route and the fix', async () => {
    const h = staticHandler(({ cookies }) => ({ theme: cookies.get('theme') }))
    await expect(h.fetch(new Request('https://x.test/account'))).rejects.toThrow("/account reads cookies, but static routes are built once for everyone: make it 'server'")
  })

  test('so is writing them, or reading the request\'s headers; a client route\'s data (built once) too', async () => {
    await expect(staticHandler(({ cookies }) => { cookies.set('a', '1'); return {} }).fetch(new Request('https://x.test/account'))).rejects.toThrow(/reads cookies/)
    await expect(staticHandler(({ request }) => ({ ua: request.headers.get('user-agent') })).fetch(new Request('https://x.test/account'))).rejects.toThrow("/account reads the request's headers, but static routes are built once for everyone: make it 'server'")
    await expect(staticHandler(({ cookies }) => ({ t: cookies.get('t') }), 'client').fetch(new Request('https://x.test/account/__data.json'))).rejects.toThrow(/reads cookies/)
  })

  test('the rest of the request is fine (its URL), and handle() still runs (cookies empty at build)', async () => {
    let handled = false
    const h = createHandler(
      { '/src/pages/account.tscl': async () => page },
      { data: { '/src/pages/account.load.ts': async () => ({ load: (({ request }: any) => ({ path: new URL(request.url).pathname })) as never }) }, hooks: { handle: ({ cookies }) => { handled = cookies.get('session') === undefined } }, dev: true },
    )
    expect(await body(await h.fetch(new Request('https://x.test/account')))).toEqual({ path: '/account' })
    expect(handled).toBe(true)
  })

  test('which server routes read cookies, for clarusjs explain', async () => {
    const h = createHandler(
      { '/src/pages/a.tscl': async () => page, '/src/pages/b.tscl': async () => page },
      { data: { '/src/pages/a.load.ts': async () => ({ load: (({ cookies }: any) => ({ x: cookies.get('x') })) as never }), '/src/pages/b.load.ts': async () => ({ load: (() => ({})) as never }) }, modes: { '/a': 'server', '/b': 'server' } },
    )
    expect(await h.readsCookies('/a')).toBe(true)
    expect(await h.readsCookies('/b')).toBe(false)
  })
})

test('#1846 review: delete() uses the attributes set() wrote, not an options object changed since', async () => {
  const h = make(({ cookies }) => {
    const o: { path: string; httpOnly?: boolean } = { path: '/account' }
    cookies.set('x', 'v', o)
    o.path = '/other'
    o.httpOnly = false
    cookies.delete('x', { path: '/account' })
    return {}
  })
  expect((await get(h)).headers.getSetCookie()).toEqual(['x=; Path=/account; HttpOnly; SameSite=Lax; Secure; Max-Age=0'])
})

// #896·3: signed cookies. HMAC-SHA256 over name=value, keyed by COOKIE_SECRET (comma-separated: the first signs, all
// verify). The value is readable; a changed value, a value moved from another cookie or an old secret fails.
describe('signed cookies', () => {
  const A = 'a'.repeat(32)
  const B = 'b'.repeat(32)
  const signedValue = (h: ReturnType<typeof make>, name = 'session') => get(h).then((r) => new RegExp(`^${name}=([^;]*)`).exec(r.headers.get('set-cookie')!)![1]!)
  const reader = () => make(({ cookies }) => ({ session: cookies.get('session', { signed: true }) ?? null, raw: cookies.get('session') ?? null }))

  test('set(…, { signed: true }) writes value.signature; get(…, { signed: true }) gives the value back only when it verifies', async () => {
    vi.stubEnv('COOKIE_SECRET', A)
    try {
      const raw = await signedValue(make(({ cookies }) => { cookies.set('session', 'user 7', { signed: true }); return { now: cookies.get('session', { signed: true }) } }))
      expect(decodeURIComponent(raw)).toMatch(/^user 7\.[\w-]{43}$/)
      expect(await body(await get(reader(), undefined, { cookie: `session=${raw}` }))).toEqual({ session: 'user 7', raw: decodeURIComponent(raw) })
      // a changed value, a signature from another name, or no signature: undefined
      const tampered = encodeURIComponent(decodeURIComponent(raw).replace('user 7', 'user 8'))
      const other = await signedValue(make(({ cookies }) => { cookies.set('theme', 'user 7', { signed: true }); return {} }), 'theme')
      expect(decodeURIComponent(other)).toMatch(/^user 7\.[\w-]{43}$/) // a real signed value, of another name
      for (const cookie of [`session=${tampered}`, `session=user%207`, `session=${other}`]) {
        expect((await body(await get(reader(), undefined, { cookie }))).session).toBeNull()
      }
    } finally { vi.unstubAllEnvs() }
  })

  test('rotation: the first secret signs, every one listed verifies; one dropped from the list no longer does', async () => {
    vi.stubEnv('COOKIE_SECRET', A)
    const old = await signedValue(make(({ cookies }) => { cookies.set('session', 'v', { signed: true }); return {} }))
    try {
      vi.stubEnv('COOKIE_SECRET', `${B},${A}`)
      expect((await body(await get(reader(), undefined, { cookie: `session=${old}` }))).session).toBe('v')
      const fresh = await signedValue(make(({ cookies }) => { cookies.set('session', 'v', { signed: true }); return {} }))
      expect(fresh).not.toBe(old)
      vi.stubEnv('COOKIE_SECRET', B)
      expect((await body(await get(reader(), undefined, { cookie: `session=${old}` }))).session).toBeNull()
      expect((await body(await get(reader(), undefined, { cookie: `session=${fresh}` }))).session).toBe('v')
    } finally { vi.unstubAllEnvs() }
  })

  test('a value that can\'t be encoded fails in set(), signed as unsigned, and a replaced write leaves no rejection behind', async () => {
    vi.stubEnv('COOKIE_SECRET', A)
    const unhandled: unknown[] = []
    const seen = (e: unknown) => unhandled.push(e)
    process.on('unhandledRejection', seen)
    try {
      const h = make(({ cookies }) => {
        let threw = ''
        try { cookies.set('session', '\uD800', { signed: true }) } catch (e) { threw = (e as Error).name }
        cookies.set('session', 'ok', { signed: true })
        return { threw }
      })
      const r = await get(h)
      expect(await body(r)).toEqual({ threw: 'URIError' })
      expect(r.headers.get('set-cookie')).toMatch(/^session=ok\.[\w-]{43}; Path=\//)
      await new Promise((done) => setTimeout(done, 20))
      expect(unhandled).toEqual([])
    } finally { process.off('unhandledRejection', seen); vi.unstubAllEnvs() }
  })

  test('signed without COOKIE_SECRET, or with one under 32 characters, is an error naming it', async () => {
    const use = make(({ cookies }) => { cookies.set('session', 'v', { signed: true }); return {} }, undefined, 'server', true)
    vi.stubEnv('COOKIE_SECRET', '')
    try {
      await expect(get(use)).rejects.toThrow("cookies.set: session is signed, but COOKIE_SECRET isn't set")
      vi.stubEnv('COOKIE_SECRET', `${A},short`)
      await expect(get(use)).rejects.toThrow('COOKIE_SECRET: each secret needs at least 32 characters')
    } finally { vi.unstubAllEnvs() }
  })
})

test('#1925: a cookie set after the response was sent (while its body streams) throws, not lost without a word', async () => {
  let later: (() => void) | undefined
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: () => '<p>x</p>' }) }, {
    endpoints: {
      '/src/pages/api/stream.ts': async () => ({
        GET: ({ cookies }: any) => {
          cookies.set('early', '1')
          later = () => cookies.set('late', '1')
          return new Response('streamed')
        },
      }),
    },
  })
  const r = await h.fetch(new Request('https://x.test/api/stream'))
  expect(r.headers.get('set-cookie')).toMatch(/^early=1/)
  expect(later).toThrow('cookies: late is set after the response was sent')
})

test('#1950: cookies.set() refuses a cookie whose name and value pass 4096 bytes (browsers drop it silently); 4096 is fine', async () => {
  const errors: string[] = []
  vi.stubEnv('COOKIE_SECRET', 'k'.repeat(32))
  const app = (value: string, signed = false) => make(({ cookies }) => { try { cookies.set('s', value, signed ? { signed } : {}) } catch (err) { errors.push((err as Error).message) } return {} })
  await app('a'.repeat(4094)).fetch(new Request('http://x/account')) // s= and 4094: 4095 bytes
  await app('a'.repeat(4095)).fetch(new Request('http://x/account')) // 4096
  expect(errors).toEqual([])
  await app('a'.repeat(4096)).fetch(new Request('http://x/account'))
  await app('é'.repeat(1400)).fetch(new Request('http://x/account')) // 6 bytes each, encoded
  await app('a'.repeat(4060), true).fetch(new Request('http://x/account'))
  expect(errors.map((e) => /is (\d+) bytes/.exec(e)?.[1])).toEqual(['4097', '8401', '4105'])
  vi.unstubAllEnvs()
})
