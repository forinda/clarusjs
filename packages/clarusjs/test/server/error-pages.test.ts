// #196: a page that fails answers with the site's 500 page (src/pages/500.tscl) and nothing internal; in development
// the error itself is thrown, so the dev server shows it with its stack.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const ok = async () => ({ render: () => '<html><head><title>Ok</title></head><body><p>ok</p></body></html>' })
const broken = async () => ({ render: () => { throw new Error('render exploded') } })
const errorPage = async () => ({ render: (p: { status?: number }) => `<html><head><title>Error</title></head><body><h1>Something broke (${p.status})</h1></body></html>` })
const data = { '/src/pages/data.load.ts': async () => ({ load: () => { throw new Error('db password wrong') } }) }
const log = vi.spyOn(console, 'error').mockImplementation(() => {})
afterEach(() => log.mockClear())

test('a throwing load() or render answers 500 with the 500 page; the details go to the log only', async () => {
  const h = createHandler({ '/src/pages/data.tscl': ok, '/src/pages/broken.tscl': broken, '/src/pages/500.tscl': errorPage }, { data, modes: { '/data': 'server', '/broken': 'server' } })
  for (const [path, detail] of [['/data', 'db password wrong'], ['/broken', 'render exploded']] as const) {
    const res = await h.fetch(new Request(`http://x${path}`))
    expect(res.status, path).toBe(500)
    expect(res.headers.get('content-type'), path).toMatch(/^text\/html/)
    const body = await res.text()
    expect(body, path).toContain('<h1>Something broke (500)</h1>')
    expect(body, path).not.toContain(detail)
    expect(log, path).toHaveBeenCalledWith(expect.stringContaining(detail), expect.any(Error))
  }
})

test('without a 500 page, or when it fails too, the answer is plain text', async () => {
  const plain = createHandler({ '/src/pages/data.tscl': ok }, { data, modes: { '/data': 'server' } })
  const res = await plain.fetch(new Request('http://x/data'))
  expect([res.status, await res.text()]).toEqual([500, 'Internal Server Error'])
  const both = createHandler({ '/src/pages/broken.tscl': broken, '/src/pages/500.tscl': broken }, { modes: { '/broken': 'server' } })
  const again = await both.fetch(new Request('http://x/broken'))
  expect([again.status, await again.text()]).toEqual([500, 'Internal Server Error'])
})

test('the 500 page itself, at /500, renders with status 200 (like /404), so it can be previewed and prerendered', async () => {
  const h = createHandler({ '/src/pages/500.tscl': errorPage })
  const res = await h.fetch(new Request('http://x/500'))
  expect(res.status).toBe(200)
  expect(await res.text()).toContain('Something broke')
  expect(await h.paths()).toContain('/500')
})

test('in development the error is thrown as it is, for the dev server to show with its stack', async () => {
  const h = createHandler({ '/src/pages/data.tscl': ok, '/src/pages/broken.tscl': broken, '/src/pages/500.tscl': errorPage }, { data, dev: true, modes: { '/data': 'server', '/broken': 'server' } })
  await expect(h.fetch(new Request('http://x/data'))).rejects.toThrow('db password wrong')
  await expect(h.fetch(new Request('http://x/broken'))).rejects.toThrow('render exploded')
})

test('review (#186): a 500 page with its own load() still gets status 500 (load() inputs are added to it)', async () => {
  const h = createHandler({ '/src/pages/500.tscl': errorPage }, { data: { '/src/pages/500.load.ts': async () => ({ load: () => ({}) }) } })
  expect(await (await h.fetch(new Request('http://x/500'))).text()).toContain('Something broke (500)')
})

test('#896: the log gets the error itself, so its stack and cause aren\'t lost (load(), endpoint, handle())', async () => {
  const cause = new Error('connection refused')
  const thrown = () => { throw new Error('query failed', { cause }) }
  const h = createHandler({ '/src/pages/data.tscl': ok }, {
    data: { '/src/pages/data.load.ts': async () => ({ load: thrown }) },
    modes: { '/data': 'server' },
    endpoints: { '/src/pages/api/x.ts': async () => ({ GET: thrown }) },
  })
  for (const path of ['/data', '/api/x']) {
    log.mockClear()
    expect((await h.fetch(new Request(`http://x${path}`))).status, path).toBe(500)
    expect(log, path).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0]![1], path).toMatchObject({ message: 'query failed', cause })
  }
  log.mockClear()
  const hooked = createHandler({ '/src/pages/data.tscl': ok }, { hooks: { handle: thrown } })
  expect((await hooked.fetch(new Request('http://x/data'))).status).toBe(500)
  expect(log).toHaveBeenCalledTimes(1)
  expect(log.mock.calls[0]![1]).toMatchObject({ message: 'query failed', cause })
})

test('#896: the 404 and 500 pages render within the request: handle() runs once, and their load() sees its locals and cookies', async () => {
  let handled = 0
  const named = async () => ({ render: (p: { user?: string; status?: number }) => `<html><head><title>E</title></head><body><p>${p.status ?? 404} for ${p.user ?? 'nobody'}</p></body></html>` })
  const h = createHandler({ '/src/pages/broken.tscl': broken, '/src/pages/404.tscl': named, '/src/pages/500.tscl': named }, {
    modes: { '/broken': 'server', '/404': 'server', '/500': 'server' },
    data: {
      '/src/pages/404.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }),
      '/src/pages/500.load.ts': async () => ({ load: ({ cookies }: any) => ({ user: cookies.get('name') }) }),
    },
    // Signed-in visitors only: an anonymous request (as the error pages were fetched before) is sent to sign in.
    hooks: { handle: ({ cookies, locals }: any) => { handled++; if (!cookies.get('name')) return new Response(null, { status: 303, headers: { location: '/sign-in' } }); locals.user = cookies.get('name') } },
  })
  const headers = { cookie: 'name=Ann' }
  const missing = await h.fetch(new Request('http://x/missing', { headers }))
  expect([missing.status, await missing.text(), handled]).toEqual([404, expect.stringContaining('<p>404 for Ann</p>'), 1])
  const failed = await h.fetch(new Request('http://x/broken', { headers }))
  expect([failed.status, await failed.text(), handled]).toEqual([500, expect.stringContaining('<p>500 for Ann</p>'), 2])
})

test('#896: an error page rendered within the request is the visitor\'s: private, even when the 404 route is static', async () => {
  const named = async () => ({ render: (p: { user?: string }) => `<html><head><title>E</title></head><body><p>${p.user}</p></body></html>` })
  const h = createHandler({ '/src/pages/404.tscl': named }, {
    data: { '/src/pages/404.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }) },
    hooks: { handle: ({ locals }: any) => { locals.user = 'ann' } },
  })
  const res = await h.fetch(new Request('http://x/missing'))
  expect([res.status, res.headers.get('cache-control')]).toEqual([404, 'private, no-store'])
})

test('#896 (current behaviour, reported): a static route the handler renders, whose load() reads locals, is not marked private', async () => {
  const h = createHandler({ '/src/pages/index.tscl': async () => ({ render: (p: { user?: string }) => `<p>${p.user}</p>` }) }, {
    data: { '/src/pages/index.load.ts': async () => ({ load: ({ locals }: any) => ({ user: locals.user }) }) },
    hooks: { handle: ({ locals }: any) => { locals.user = 'ann' } },
  })
  const res = await h.fetch(new Request('http://x/'))
  expect([await res.text(), res.headers.get('cache-control')]).toEqual([expect.stringContaining('<p>ann</p>'), null])
})
