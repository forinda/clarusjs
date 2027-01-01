// #2152: a route's load(), endpoint or guard called with the context the server builds, through the server's own
// handler (cookies, status(), cache(), the write check, handle()'s locals), without a build, so vi.mock() reaches what
// the module imports.
import { expect, test, vi } from 'vitest'
import { error, redirect, type GuardContext, type LoadContext } from '../../src/server/handler.ts'
import { callEndpoint, callGuard, callLoad } from '../../src/testing.ts'

test('callLoad(): what load() returned, with the route\'s params, cookies and locals; its status and answer', async () => {
  const page = {
    load({ params, cookies, locals, url, status, cache }: LoadContext<{ workspaceId: string }>) {
      if (url.searchParams.get('missing')) status(404)
      cache('public, max-age=60')
      return { workspace: params.workspaceId, session: cookies.get('session'), user: (locals as { user?: string }).user }
    },
  }
  const { data, status, response } = await callLoad(page, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'abc' }, locals: { user: 'ada' } })
  expect(data).toEqual({ workspace: 'abc', session: undefined, user: 'ada' })
  expect(status).toBe(200)
  expect(response.headers.get('cache-control')).toBe('public, max-age=60')
  // with a cookie: the server's own rule, private
  const signed = await callLoad(page, { route: '/workspace/[workspaceId]/services', url: '/workspace/abc/services?missing=1', cookies: { session: 's1' } })
  expect(signed.data).toEqual({ workspace: 'abc', session: 's1', user: undefined })
  expect(signed.status).toBe(404)
  expect(signed.response.headers.get('cache-control')).toBe('private, no-store')
})

test('callLoad(): a Response load() answers with is the answer, and data is undefined', async () => {
  const gone = await callLoad({ load: () => error(404) })
  expect(gone.data).toBe(undefined)
  expect(gone.status).toBe(404)
  const moved = await callLoad({ load: () => redirect('/login') }, { route: '/account' })
  expect([moved.status, moved.response.headers.get('location')]).toEqual([302, '/login'])
})

test('callLoad(): a cookie load() sets is on the answer; a load() that throws rejects, as in dev', async () => {
  const { response } = await callLoad({ load: ({ cookies }: LoadContext) => { cookies.set('seen', '1'); return {} } })
  expect(response.headers.get('set-cookie')).toMatch(/^seen=1/)
  await expect(callLoad({ load: () => { throw new Error('db down') } })).rejects.toThrow('db down')
})

test('callEndpoint(): the Response, a JSON body sent as one; the write check as the server makes it', async () => {
  const api = { async POST({ request, params }: Omit<LoadContext<{ id: string }>, 'status' | 'cache'>) { return Response.json({ id: params.id, got: await request.json() }) } }
  const res = await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' }, method: 'POST', body: { to: 'monday' } })
  expect(res.status).toBe(200)
  expect(await res.json()).toEqual({ id: '42', got: { to: 'monday' } })
  // from another site: refused, as the server refuses it
  const other = await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' }, method: 'POST', body: { to: 'monday' }, headers: { origin: 'https://evil.test' } })
  expect(other.status).toBe(403)
  // a method it doesn't have
  expect((await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' } })).status).toBe(405)
})

test('callGuard(): its Response, or undefined when it lets the request through; what it put in locals is there after', async () => {
  const guard = {
    guard({ locals, params }: GuardContext<{ workspaceId: string }>) {
      if (params.workspaceId !== 'mine') return error(404)
      ;(locals as { nav?: string[] }).nav = ['services']
    },
  }
  expect((await callGuard(guard, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'other' } }))?.status).toBe(404)
  const locals: { nav?: string[] } = {}
  expect(await callGuard(guard, { route: '/workspace/[workspaceId]/services', params: { workspaceId: 'mine' }, locals })).toBe(undefined)
  expect(locals.nav).toEqual(['services'])
})

// vi.mock() reaches what the module imports: the module is the test's own import, not a built bundle's
vi.mock('./fixtures/db.ts', () => ({ workspaceNav: async (id: string) => (id === 'abc' ? ['services', 'staff'] : undefined) }))

test('callLoad(): vi.mock() reaches the load() module\'s imports; a page\'s form POST with fail() renders it again', async () => {
  const page = await import('./fixtures/services.load.ts')
  const route = '/workspace/[workspaceId]/services'
  expect((await callLoad(page, { route, params: { workspaceId: 'abc' } })).data).toEqual({ nav: ['services', 'staff'], errors: undefined })
  expect((await callLoad(page, { route, params: { workspaceId: 'nope' } })).status).toBe(404)
  const posted = await callLoad(page, { route, params: { workspaceId: 'abc' }, method: 'POST', body: new URLSearchParams({ name: '' }) })
  expect(posted.status).toBe(400)
  expect(posted.data).toEqual({ nav: ['services', 'staff'], errors: { name: 'Required' } })
})
