// #1939: a thrown redirect() or error() (as Next, Remix and SvelteKit have them thrown) is the answer, as returned.
import { expect, test } from 'vitest'
import { createHandler, error, redirect } from '../../src/server/handler.ts'

const page = async () => ({ render: () => '<p>page</p>' })

test("load(), a guard and an endpoint that throw a Response answer with it", async () => {
  const reported: unknown[] = []
  const site = createHandler(
    { '/src/pages/a.tscl': page, '/src/pages/b/index.tscl': page, '/src/pages/c.tscl': page },
    {
      modes: { '/a': 'server', '/b': 'server', '/c': 'server' },
      data: {
        '/src/pages/a.load.ts': async () => ({ load: () => { throw redirect('/login') } }),
        '/src/pages/c.load.ts': async () => ({ load: () => { throw error(404) } }),
      },
      guards: { '/src/pages/b/+guard.ts': async () => ({ guard: () => { throw redirect('/login', 303) } }) },
      endpoints: { '/src/pages/api/x.ts': async () => ({ GET: () => { throw redirect('/elsewhere') } }) },
      hooks: { handleError: ({ error }: { error: unknown }) => void reported.push(error) },
    } as never,
  )
  const a = await site.fetch(new Request('http://x/a'))
  expect([a.status, a.headers.get('location')]).toEqual([302, '/login'])
  const b = await site.fetch(new Request('http://x/b'))
  expect([b.status, b.headers.get('location')]).toEqual([303, '/login'])
  expect((await site.fetch(new Request('http://x/c'))).status).toBe(404)
  const x = await site.fetch(new Request('http://x/api/x'))
  expect([x.status, x.headers.get('location')]).toEqual([302, '/elsewhere'])
  expect(reported).toEqual([])
})
