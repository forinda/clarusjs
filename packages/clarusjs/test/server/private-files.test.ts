// #1649: a `_` file in a pages folder is private: not a page and not an endpoint, as the route types already have it.
import { expect, test } from 'vitest'
import { createHandler, isPageFile } from '../../src/server/handler.ts'

test('a _ page or endpoint is not a route; a page beside it is', async () => {
  const app = createHandler({
    '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
    '/src/pages/_draft.tscl': async () => ({ render: () => '<h1>draft</h1>' }),
    '/src/pages/blog/_wip.tscl': async () => ({ render: () => '<h1>wip</h1>' }),
  }, { endpoints: { '/src/pages/api/_util.ts': async () => ({ GET: () => new Response('util') }) } })
  expect(app.routes).toEqual(['/'])
  for (const path of ['/_draft', '/blog/_wip', '/api/_util']) expect((await app.fetch(new Request(`http://x${path}`))).status, path).toBe(404)
  expect(app.serverRoutes).not.toContain('/api/_util')
})

test('only the file name counts: a _ folder above the project hides nothing', () => {
  expect(isPageFile('/home/me/_work/site/src/pages/about.tscl')).toBe(true)
  expect(isPageFile('/home/me/_work/site/src/pages/_about.tscl')).toBe(false)
  expect(isPageFile('/src/pages/+layout.tscl')).toBe(false)
})

test('a _ endpoint is left out of the endpoint list (types, manifest, function paths) too', async () => {
  const { isEndpointFile } = await import('../../src/check/route-types.ts')
  expect(isEndpointFile('src/pages/api/_util.ts')).toBe(false)
  expect(isEndpointFile('src/pages/api/users.ts')).toBe(true)
  expect(isEndpointFile('src/pages/api/+config.ts')).toBe(false)
})
