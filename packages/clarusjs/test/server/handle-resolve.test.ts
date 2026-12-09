// #896: handle() can change the answer: resolve() gives the page's (or endpoint's) Response, to add headers to or replace.
import { expect, test } from 'vitest'
import { createHandler, type Handle } from '../../src/server/handler.ts'

const page = async () => ({ render: () => '<html><head><title>Ok</title></head><body><p>ok</p></body></html>' })
const loads: string[] = []
const data = { '/src/pages/index.load.ts': async () => ({ load: ({ locals }: any) => { loads.push(locals.user); return {} } }) }
const app = (handle: Handle) => createHandler({ '/src/pages/index.tscl': page }, { data, modes: { '/': 'server' }, hooks: { handle } })

test('a header added to what resolve() gives reaches the visitor, with locals set before it and cookies set after', async () => {
  loads.length = 0
  const h = app(async ({ locals, cookies, resolve }) => {
    locals.user = 'ann'
    const response = await resolve()
    response.headers.set('content-security-policy', "default-src 'self'")
    cookies.set('seen', '1')
    return response
  })
  const res = await h.fetch(new Request('http://x/'))
  expect(res.status).toBe(200)
  expect(res.headers.get('content-security-policy')).toBe("default-src 'self'")
  expect(res.headers.get('set-cookie')).toContain('seen=1')
  expect(res.headers.get('cache-control')).toBe('private, no-store') // a server route, as without handle()
  expect(await res.text()).toContain('<p>ok</p>')
  expect(loads).toEqual(['ann'])
})

test('resolve() renders once: called twice, or called and nothing returned, the page still loads once', async () => {
  loads.length = 0
  const twice = await app(async ({ resolve }) => { await resolve(); return resolve() }).fetch(new Request('http://x/'))
  expect(await twice.text()).toContain('<p>ok</p>')
  const nothing = await app(async ({ resolve }) => { await resolve() }).fetch(new Request('http://x/'))
  expect(await nothing.text()).toContain('<p>ok</p>')
  expect(loads).toHaveLength(2)
})

test('a static route\'s answer through resolve() stays public; another Response still answers instead', async () => {
  const h = createHandler({ '/src/pages/index.tscl': page }, { hooks: { handle: ({ resolve }) => resolve() } })
  expect((await h.fetch(new Request('http://x/'))).headers.get('cache-control')).toBeNull()
  const teapot = app(() => new Response('no', { status: 418 }))
  expect((await teapot.fetch(new Request('http://x/'))).status).toBe(418)
})

test('only the resolved answer itself keeps its cache headers: another Response after resolve() is private', async () => {
  const h = (handle: Handle) => createHandler({ '/src/pages/index.tscl': page }, { hooks: { handle } })
  const same = await h(async ({ resolve }) => resolve()).fetch(new Request('http://x/'))
  expect(same.headers.get('cache-control')).toBeNull()
  const own = await h(async ({ resolve }) => { await resolve(); return new Response('for ann') }).fetch(new Request('http://x/'))
  expect(own.headers.get('cache-control')).toBe('private, no-store')
  const copy = await h(async ({ resolve }) => { const r = await resolve(); return new Response(r.body, r) }).fetch(new Request('http://x/'))
  expect(copy.headers.get('cache-control')).toBe('private, no-store')
})
