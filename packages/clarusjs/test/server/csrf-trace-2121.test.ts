// #2121: a write the CSRF check refuses never reaches the endpoint, so the dev trace names the check: x-clarusjs-answered-by
// says csrf, Server-Timing has no endpoint entry, handleTrace() hears a csrf step, and the dev server says why it refused.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { tracer, type TraceRecord } from '../../src/server/trace.ts'

afterEach(() => vi.restoreAllMocks())

function app(opts: { dev?: boolean; heard?: unknown[] } = {}) {
  const ran: string[] = []
  const seen: TraceRecord[] = []
  const h = createHandler(
    {
      '/src/pages/index.tscl': async () => ({ render: () => '<p>Hi</p>' }),
      '/src/pages/signup.tscl': async () => ({ render: () => '<form method="post"></form>' }),
    },
    {
      modes: { '/*': 'server' },
      dev: opts.dev,
      endpoints: {
        '/src/pages/thing.ts': async () => ({ POST: () => { ran.push('thing'); return Response.json({ ok: true }) } }),
        '/src/pages/read.ts': async () => ({ GET: () => Response.json({ ok: true }) }),
      },
      data: { '/src/pages/signup.load.ts': async () => ({ POST: () => { ran.push('signup'); return new Response('posted') }, load: () => ({}) }) },
      hooks: opts.heard ? { handleTrace: (t: unknown) => { opts.heard!.push(t) } } : undefined,
      trace: tracer((r) => seen.push(r)),
    },
  )
  const call = (path: string, headers: Record<string, string> = {}) => h.fetch(new Request(`http://x.test${path}`, { method: 'POST', headers: { cookie: 'a=1', ...headers } }))
  return { ran, seen, call }
}

test('a refused endpoint write is answered by csrf, with no endpoint timing, and the endpoint never runs', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { ran, seen, call } = app()
  const r = await call('/thing')
  expect(r.status).toBe(403)
  expect(await r.text()).toBe('Forbidden: cross-site request')
  expect(ran).toEqual([])
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('csrf src/pages/thing.ts')
  expect(r.headers.get('server-timing')).toMatch(/^csrf;dur=[\d.]+;desc="src\/pages\/thing\.ts"$/)
  expect(seen[0]!.steps.map((s) => [s.step, s.file, s.answered])).toEqual([['csrf', 'src/pages/thing.ts', true]])
})

test('a refused page post is answered by csrf too, before its POST runs', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { ran, call } = app()
  const r = await call('/signup')
  expect(r.status).toBe(403)
  expect(ran).toEqual([])
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('csrf src/pages/signup.load.ts')
  expect(r.headers.get('server-timing')).not.toMatch(/endpoint;/)
})

test('an allowed write is still the endpoint, and a write to a read-only endpoint is still 405, not 403', async () => {
  const { ran, call } = app()
  const ok = await call('/thing', { referer: 'http://x.test/' })
  expect(ok.status).toBe(200)
  expect(ok.headers.get('x-clarusjs-answered-by')).toBe('endpoint src/pages/thing.ts')
  expect(ran).toEqual(['thing'])
  const ro = await call('/read')
  expect(ro.status).toBe(405)
  expect(ro.headers.get('x-clarusjs-answered-by')).toBe('endpoint src/pages/read.ts')
})

test('handleTrace() hears the csrf step', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const heard: { steps: { step: string; file: string }[] }[] = []
  const { call } = app({ heard })
  await call('/thing')
  await vi.waitFor(() => expect(heard).toHaveLength(1))
  expect(heard[0]!.steps.map((s) => [s.step, s.file])).toEqual([['csrf', 'src/pages/thing.ts']])
})

test('in dev, the server says which write it refused and why', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { call } = app({ dev: true })
  await call('/thing')
  const lines = warn.mock.calls.map((c) => String(c[0]))
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain('POST /thing')
  expect(lines[0]).toContain('src/pages/thing.ts')
  expect(lines[0]).toContain('cross-site')
  expect(lines[0]).toContain('Origin')
  expect(lines[0]).toContain('export const csrf = false')
})

test('outside dev, a refusal logs nothing', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { call } = app()
  await call('/thing')
  expect(warn).not.toHaveBeenCalled()
})
