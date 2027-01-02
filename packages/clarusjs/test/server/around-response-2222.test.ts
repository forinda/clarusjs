// #2222: in a +around.ts, as in a guard (#1939), a thrown Response is the answer (redirect(), error()); a hook's
// error() gets the site's page for that status, as a guard's does; HEAD gets no body from a hook's own answer.
import { expect, test } from 'vitest'
import { createHandler, error, redirect } from '../../src/server/handler.ts'

const h = createHandler(
  {
    '/src/pages/a/index.tscl': async () => ({ render: () => '<h1>a</h1>' }),
    '/src/pages/b/index.tscl': async () => ({ render: () => '<h1>b</h1>' }),
    '/src/pages/c/index.tscl': async () => ({ render: () => '<h1>c</h1>' }),
    '/src/pages/403.tscl': async () => ({ render: () => '<h1>no entry</h1>' }),
  },
  {
    modes: { '/a': 'server', '/b': 'server', '/c': 'server', '/403': 'server' },
    arounds: {
      '/src/pages/a/+around.ts': async () => ({ around: () => { throw redirect('/elsewhere') } }),
      '/src/pages/b/+around.ts': async () => ({ around: () => error(403) }),
      '/src/pages/c/+around.ts': async () => ({ around: () => new Response('own body', { headers: { 'content-type': 'text/plain' } }) }),
    },
    endpoints: { '/src/pages/a/api.ts': async () => ({ GET: () => Response.json({ ok: true }) }) },
  },
)
const get = (path: string, method = 'GET') => h.fetch(new Request(`https://x.test${path}`, { method }))

test('a thrown redirect is the answer, on a page and an endpoint', async () => {
  for (const path of ['/a', '/a/api']) {
    const r = await get(path)
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('/elsewhere')
  }
})

test("a returned error() gets the site's page for the status", async () => {
  const r = await get('/b')
  expect(r.status).toBe(403)
  expect(await r.text()).toContain('<h1>no entry</h1>')
})

test("HEAD: no body from a hook's own answer", async () => {
  const r = await get('/c', 'HEAD')
  expect(r.status).toBe(200)
  expect(await r.text()).toBe('')
  expect(await (await get('/b', 'HEAD')).text()).toBe('')
})
