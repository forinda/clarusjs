// #1621: a +config.ts in an endpoint folder sets options (the body limit) for every endpoint below it: an endpoint's own
// first, then the nearest folder's +config.ts, outer ones, the folder entry in api.dirs, then the site's.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { defineHandler } from '../../src/server/endpoint.ts'
import type { Folder } from '../../src/server/folders.ts'

const echo = async ({ request }: { request: Request }) => new Response(String((await request.arrayBuffer()).byteLength))
const folders: Folder[] = [{ dir: 'src/pages', prefix: '' }, { dir: 'src/api', prefix: '/api', api: true, bodyLimit: 2000 }]
const app = () => createHandler({}, {
  bodyLimit: 1000,
  folders,
  endpoints: {
    '/src/pages/up/a.ts': async () => ({ POST: echo }),
    '/src/pages/up/deep/b.ts': async () => ({ POST: echo }),
    '/src/pages/up/deep/own.ts': async () => ({ POST: echo, config: { bodyLimit: 9000 } }),
    '/src/pages/up.ts': async () => ({ POST: echo }),
    '/src/pages/other.ts': async () => ({ POST: echo }),
    '/src/api/x.ts': async () => ({ POST: echo }),
    '/src/api/big/y.ts': async () => ({ POST: echo }),
  },
  configs: {
    '/src/pages/up/+config.ts': { config: { bodyLimit: 5000 } },
    '/src/pages/up/deep/+config.ts': { config: { bodyLimit: 7000 } },
    '/src/api/big/+config.ts': { config: { bodyLimit: 8000 } },
  },
} as never)

test('the nearest +config.ts wins, an endpoint\'s own config wins over it, and x.ts counts as inside x/', async () => {
  const h = app()
  const limit = (path: string) => h.routeBodyLimit(`https://x.test${path}`, 'POST')
  expect(await limit('/up/a')).toBe(5000)
  expect(await limit('/up/deep/b')).toBe(7000)
  expect(await limit('/up/deep/own')).toBe(9000)
  expect(await limit('/up')).toBe(5000)
  expect(await limit('/other')).toBeUndefined() // the site's
  // An API folder's bodyLimit, under a +config.ts inside it.
  expect(await limit('/api/x')).toBe(2000)
  expect(await limit('/api/big/y')).toBe(8000)
})

test('a defineHandler() without its own bodyLimit takes its folder\'s', async () => {
  const body = { '~standard': { version: 1 as const, vendor: 't', validate: (v: unknown) => ({ value: v }) } }
  const POST = defineHandler({ body }, ({ body }) => ({ n: String(body).length }))
  const h = createHandler({}, { bodyLimit: 1000, endpoints: { '/src/pages/up/x.ts': async () => ({ POST }) }, configs: { '/src/pages/up/+config.ts': { config: { bodyLimit: 5000 } } } } as never)
  const send = (n: number) => h.fetch(new Request('https://x.test/up/x', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://x.test' }, body: JSON.stringify('x'.repeat(n)) }))
  expect(await (await send(3000)).json()).toEqual({ n: 3000 })
  expect((await send(6000)).status).toBe(413)
})

test('a bad value is an error naming the file', () => {
  expect(() => createHandler({}, { configs: { '/src/pages/up/+config.ts': { config: { bodyLimit: '5mb' } } } } as never)).toThrow(/src\/pages\/up\/\+config\.ts: config\.bodyLimit/)
  expect(() => createHandler({}, { configs: { '/src/pages/up/+config.ts': { config: { size: 1 } } } } as never)).toThrow(/src\/pages\/up\/\+config\.ts: config\.size is not an option/)
  // A value JSON can't write (a bigint) still names the file.
  expect(() => createHandler({}, { configs: { '/src/pages/up/+config.ts': { config: { bodyLimit: 1n } } } } as never)).toThrow(/src\/pages\/up\/\+config\.ts: config\.bodyLimit: .*not 1/)
})
