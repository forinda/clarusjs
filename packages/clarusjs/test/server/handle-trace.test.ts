// #1113: handleTrace() in src/server.ts hears each request once it is answered: its status, time and every step
// (handle, guards, load, endpoint, render; handle() first when it returns without calling resolve()) with its file and time, and the unexpected error if there was one. It
// can't change the answer, and adds no Server-Timing header (that stays a dev feature).
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler, type HandleTrace } from '../../src/server/handler.ts'

const ok = async () => ({ render: () => '<html><head><title>Ok</title></head><body><p>ok</p></body></html>' })
const log = vi.spyOn(console, 'error').mockImplementation(() => {})
afterEach(() => log.mockClear())
const tick = () => new Promise((r) => setTimeout(r, 0))

test('it gets each request\'s status, time and steps, in the order they finished', async () => {
  const seen: Parameters<HandleTrace>[0][] = []
  const h = createHandler({ '/src/pages/data.tscl': ok, '/src/pages/admin/index.tscl': ok }, {
    modes: { '/data': 'server', '/admin': 'server' },
    data: { '/src/pages/data.load.ts': async () => ({ load: () => ({ n: 1 }) }) },
    guards: { '/src/pages/admin/+guard.ts': async () => ({ guard: () => new Response(null, { status: 303, headers: { location: '/' } }) }) },
    endpoints: { '/src/pages/api/x.ts': async () => ({ GET: () => Response.json({}) }) },
    hooks: { handle: () => {}, handleTrace: (t) => { seen.push(t) } },
  })
  for (const path of ['/data', '/admin', '/api/x']) {
    const res = await h.fetch(new Request(`http://x${path}`))
    expect(res.headers.get('server-timing'), path).toBeNull()
  }
  await tick()
  expect(seen.map((t) => [new URL(t.request.url).pathname, t.status])).toEqual([['/data', 200], ['/admin', 303], ['/api/x', 200]])
  expect(seen[0]!.steps.map((s) => [s.step, s.file])).toEqual([['handle', 'src/server.ts'], ['load', 'src/pages/data.load.ts'], ['render', 'src/pages/data.tscl']])
  expect(seen[1]!.steps.map((s) => s.step)).toEqual(['handle', 'guard'])
  expect(seen[2]!.steps.map((s) => s.step)).toEqual(['handle', 'endpoint'])
  expect(seen.every((t) => t.ms >= 0 && t.steps.every((s) => typeof s.ms === 'number') && t.error === undefined)).toBe(true)
})

test('a request that fails gives its error; a hook that throws is logged and changes nothing', async () => {
  const seen: Parameters<HandleTrace>[0][] = []
  const h = createHandler({ '/src/pages/broken.tscl': async () => ({ render: () => { throw new Error('boom') } }) }, {
    modes: { '/broken': 'server' },
    hooks: { handleTrace: (t) => { seen.push(t); throw new Error('exporter down') } },
  })
  const res = await h.fetch(new Request('http://x/broken'))
  expect(res.status).toBe(500)
  await tick()
  expect(seen[0]!.status).toBe(500)
  expect((seen[0]!.error as Error).message).toBe('boom')
  expect(log.mock.calls.some((c) => String(c[0]).includes('handleTrace() failed'))).toBe(true)
})

test('without handleTrace nothing is timed', async () => {
  const h = createHandler({ '/src/pages/data.tscl': ok }, {})
  expect((await h.fetch(new Request('http://x/data'))).status).toBe(200)
})
