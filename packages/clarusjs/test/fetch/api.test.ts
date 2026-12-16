// #1594: api(route, method, input) calls an endpoint by its route: params filled in (encoded), query from an object,
// body sent as request() sends it, under the site's base. Typed through the generated .clarusjs/endpoints.d.ts.
import { afterEach, expect, test, vi } from 'vitest'
import { api } from '../../src/fetch/index.ts'

afterEach(() => { vi.unstubAllGlobals() })
// Under a base the route is prefixed as href() does (the same sitePrefix): proven on the docs site's base suite.
const stub = (res: () => Response = () => Response.json({ ok: true })) => {
  const fn = vi.fn(async (_url: string | URL, _init?: RequestInit) => res())
  vi.stubGlobal('fetch', fn)
  return fn
}

test('params are filled in and encoded; the answer is read like request()', async () => {
  const fn = stub()
  expect(await api('/api/users/[id]', 'GET', { params: { id: 'a b' } })).toEqual({ ok: true })
  expect(fn.mock.calls[0]![0]).toBe('/api/users/a%20b')
  expect(fn.mock.calls[0]![1]!.method).toBe('GET')
})

test('a catch-all is filled segment by segment', async () => {
  const fn = stub()
  await api('/api/x/[...rest]', 'GET', { params: { rest: 'a/b c' } })
  expect(fn.mock.calls[0]![0]).toBe('/api/x/a/b%20c')
})

test('query: arrays as repeated keys, numbers and booleans as strings, undefined left out', async () => {
  const fn = stub()
  await api('/api/items', 'GET', { query: { tag: ['a', 'b'], n: 2, on: true, skip: undefined } })
  expect(fn.mock.calls[0]![0]).toBe('/api/items?tag=a&tag=b&n=2&on=true')
})

test('body: an object goes as JSON, FormData as is', async () => {
  const fn = stub()
  await api('/api/items', 'POST', { body: { name: 'Ada' } })
  const init = fn.mock.calls[0]![1]!
  expect(init.body).toBe('{"name":"Ada"}')
  expect(new Headers(init.headers).get('content-type')).toBe('application/json')
  const form = new FormData()
  await api('/api/items', 'POST', { body: form })
  expect(fn.mock.calls[1]![1]!.body).toBe(form)
})

test('a 400 throws a ResponseError whose data is the problem details', async () => {
  stub(() => new Response(JSON.stringify({ title: 'Invalid request', status: 400, part: 'body', issues: [] }), { status: 400, headers: { 'content-type': 'application/problem+json' } }))
  await expect(api('/api/items', 'POST', { body: {} })).rejects.toMatchObject({ status: 400, data: { part: 'body' } })
})

test('review: the query string is built without URLSearchParams.size (missing in older browsers)', async () => {
  const fn = stub()
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')!
  Object.defineProperty(URLSearchParams.prototype, 'size', { configurable: true, get: () => undefined })
  try {
    await api('/api/items', 'GET', { query: { a: 1 } })
  } finally {
    Object.defineProperty(URLSearchParams.prototype, 'size', size)
  }
  expect(fn.mock.calls[0]![0]).toBe('/api/items?a=1')
})

test('#1597 review: a HEAD answer has no body to read, even with a JSON content type', async () => {
  stub(() => new Response(null, { status: 200, headers: { 'content-type': 'application/json' } }))
  expect(await api('/api/items', 'HEAD')).toBeUndefined()
})

test('#1598: a bad param from api() names the route, not href()', async () => {
  const { api } = await import('../../src/fetch/index.ts')
  expect(() => api('/api/users/[id]' as never, 'GET' as never, { params: { id: '..' } } as never)).toThrow(/^route '\/api\/users\/\[id\]': "\.\." for id/)
})
