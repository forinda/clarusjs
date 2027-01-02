// #2231: waitUntil() in a load() of a route built once ('static' or 'client') is refused, as status() and cache() are:
// the work would run once, at build, never per visit. A 'server' route's is kept.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { settled, waitUntil } from '../../src/server/wait-until.ts'

const app = (mode: 'static' | 'client' | 'server') => createHandler(
  { '/src/pages/visit.tscl': async () => ({ render: () => '<h1>visit</h1>' }) },
  {
    dev: true,
    modes: { '/visit': mode },
    client: { '/src/pages/visit.tscl': '/x.js' },
    data: { '/src/pages/visit.load.ts': async () => ({ load: () => { waitUntil(Promise.resolve()); return {} } }) },
  } as never,
)
const call = (h: ReturnType<typeof app>, path: string) => h.fetch(new Request(`https://x.test${path}`))

test.each(['static', 'client'] as const)('refused on a %s route', async (mode) => {
  await expect(call(app(mode), mode === 'client' ? '/visit/__data.json' : '/visit')).rejects.toThrow(
    "/visit calls waitUntil(), but static and client routes are built once: the work would run once, at build, never per visit. Make it 'server' (routes in vite.config.ts), or do the work in the build")
})

test("kept on a 'server' route", async () => {
  const r = await call(app('server'), '/visit')
  expect(r.status).toBe(200)
  await settled()
})
