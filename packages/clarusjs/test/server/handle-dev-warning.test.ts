// In development, handle() runs for every request; in production it runs for a static or client route only when the
// build prerenders it. Answering or setting locals for such a route warns, once per route, naming it and the fix.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler, type Handle } from '../../src/server/handler.ts'

const page = async () => ({ render: () => '<p>ok</p>' })
const pages = { '/src/pages/a.tscl': page, '/src/pages/b/[id].tscl': page, '/src/pages/account.tscl': page, '/src/pages/app.tscl': page }
const modes = { '/account': 'server', '/app': 'client' } as const
const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
afterEach(() => warn.mockClear())
const warnings = () => warn.mock.calls.map(([m]) => String(m))
const call = (h: { fetch(r: Request): Promise<Response> }, path: string) => h.fetch(new Request(`http://x${path}`))

test('setting locals for a static route with a load() warns once per route; one without a load(), a server route or a handle() that sets nothing does not', async () => {
  const handle: Handle = ({ locals, request }) => { if (!new URL(request.url).pathname.startsWith('/quiet')) (locals as { user?: string }).user = 'ann' }
  // Only a load() reads locals: /a has none, so a signed-in developer opening it gets no warning.
  const data = { '/src/pages/b/[id].load.ts': async () => ({ load: () => ({}) }) }
  const h = createHandler(pages, { dev: true, modes, data, hooks: { handle } })
  for (const path of ['/a', '/a', '/b/1', '/b/2', '/account']) await call(h, path)
  expect(warnings()).toEqual([
    "[clarusjs] src/server.ts: handle() sets locals for /b/[id], but /b/[id] is 'static': built once, it runs handle() only at build time, without a visitor. Make it 'server' (routes: { '/b/[id]': 'server' }) or move the logic to an endpoint.",
  ])
  // A component's loader reads locals too: its page warns.
  const withComponent = createHandler(pages, { dev: true, modes, componentLoaders: { '/a': ['/src/components/who.load.ts'] }, componentData: { '/src/components/who.load.ts': async () => ({ load: () => ({}) }) }, hooks: { handle } })
  await call(withComponent, '/a')
  expect(warnings()).toHaveLength(2)
  expect(warnings()[1]).toContain('sets locals for /a,')
  const quiet = createHandler({ '/src/pages/quiet.tscl': page }, { dev: true, hooks: { handle } })
  await call(quiet, '/quiet')
  expect(warnings()).toHaveLength(2)
})

test("answering for a client route warns, for its data request too; production doesn't warn", async () => {
  const handle: Handle = () => new Response(null, { status: 302, headers: { location: '/login' } })
  const h = createHandler(pages, { dev: true, modes, hooks: { handle } })
  expect((await call(h, '/app/__data.json')).status).toBe(302)
  await call(h, '/app')
  expect(warnings()).toEqual([
    "[clarusjs] src/server.ts: handle() answers /app, but /app is 'client': built once, it runs handle() only at build time, without a visitor. Make it 'server' (routes: { '/app': 'server' }) or move the logic to an endpoint.",
  ])
  await call(createHandler(pages, { modes, hooks: { handle } }), '/a')
  expect(warnings()).toHaveLength(1)
})

test('a handle() that returns the resolved answer, or answers an unknown path, does not warn', async () => {
  const h = createHandler(pages, { dev: true, modes, hooks: { handle: ({ resolve }) => resolve() } })
  await call(h, '/a')
  const other = createHandler(pages, { dev: true, modes, hooks: { handle: () => new Response('no') } })
  await call(other, '/nowhere')
  expect(warnings()).toEqual([])
})
