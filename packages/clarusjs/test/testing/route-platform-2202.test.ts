// #2202: callLoad(), callEndpoint() and callGuard() take the host's `platform` (what an adapter passes: Cloudflare's
// env) and plugin values for `app`, the latter for that call only, so a test sets neither by hand for every later one.
import { expect, test } from 'vitest'
import { app } from '../../src/server/provide.ts'
import { callEndpoint, callLoad } from '../../src/testing.ts'

test('platform reaches the route', async () => {
  const mod = { load: ({ platform }: { platform: { env?: { DB?: string } } }) => ({ db: platform.env?.DB }) }
  const { data } = await callLoad(mod, { route: '/x', platform: { env: { DB: 'd1' } } })
  expect(data).toEqual({ db: 'd1' })
})

test('app values are the call\'s, and gone after it', async () => {
  const mod = { GET: () => Response.json({ db: (app as Record<string, unknown>).db }) }
  const res = await callEndpoint(mod, { route: '/api', app: { db: 'fake' } })
  expect(await res.json()).toEqual({ db: 'fake' })
  expect((app as Record<string, unknown>).db).toBeUndefined()
  expect(await (await callEndpoint(mod, { route: '/api' })).json()).toEqual({})
})
