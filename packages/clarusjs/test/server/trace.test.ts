// #1655: the dev request trace. With `trace`, the handler records handle(), each guard, load(), the endpoint and the
// render, with their times and which one answered; the response says so in Server-Timing and x-clarusjs-answered-by.
// Without it (every build), nothing is recorded and neither header is sent.
import { expect, test } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'
import { tracer, type TraceRecord } from '../../src/server/trace.ts'

const pages = {
  '/src/pages/index.tscl': async () => ({ render: () => '<h1>home</h1>' }),
  '/src/pages/admin/index.tscl': async () => ({ render: () => '<h1>admin</h1>' }),
  '/src/pages/moved.tscl': async () => ({ render: () => '<h1>moved</h1>' }),
}
const options = (trace?: (r: TraceRecord) => void, handle?: any) => ({
  modes: { '/admin/*': 'server' as const, '/moved': 'server' as const },
  data: { '/src/pages/moved.load.ts': async () => ({ load: () => new Response(null, { status: 307, headers: { location: '/' } }) }) },
  guards: {
    '/src/pages/admin/+guard.ts': async () => ({ guard: ({ cookies }: any) => (cookies.get('user') ? undefined : new Response(null, { status: 303, headers: { location: '/' } })) }),
  },
  endpoints: { '/src/pages/api/ping.ts': async () => ({ GET: () => Response.json({ pong: true }) }) },
  hooks: handle ? { handle } : undefined,
  trace: trace && tracer(trace),
})
const traced = (handle?: any) => {
  const seen: TraceRecord[] = []
  const h = createHandler(pages, options((r) => seen.push(r), handle))
  const call = (path: string, init: RequestInit = {}) => h.fetch(new Request(`https://x.test${path}`, init))
  return { seen, call }
}

test('a guard that answers is named, with the steps before it', async () => {
  const { seen, call } = traced()
  const r = await call('/admin')
  expect(r.status).toBe(303)
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('guard src/pages/admin/+guard.ts')
  expect(r.headers.get('server-timing')).toMatch(/^guard;dur=[\d.]+;desc="src\/pages\/admin\/\+guard\.ts"$/)
  expect(seen).toHaveLength(1)
  expect(seen[0]).toMatchObject({ method: 'GET', path: '/admin', status: 303, answeredBy: { step: 'guard', file: 'src/pages/admin/+guard.ts' } })
  expect(seen[0]!.steps.map((s) => [s.step, s.file, s.answered])).toEqual([['guard', 'src/pages/admin/+guard.ts', true]])
  expect(seen[0]!.ms).toBeGreaterThanOrEqual(0)
})

test('a guard that lets the request on, then the render that answers', async () => {
  const { seen, call } = traced()
  const r = await call('/admin', { headers: { cookie: 'user=ada' } })
  expect(r.status).toBe(200)
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('render src/pages/admin/index.tscl')
  expect(seen[0]!.steps.map((s) => [s.step, s.answered])).toEqual([['guard', false], ['render', true]])
  expect(r.headers.get('server-timing')!.split(', ').map((t) => t.split(';')[0])).toEqual(['guard', 'render'])
})

test('a load() that answers (a redirect) is named', async () => {
  const { seen, call } = traced()
  const r = await call('/moved')
  expect(r.status).toBe(307)
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('load src/pages/moved.load.ts')
  expect(seen[0]!.steps.map((s) => s.step)).toEqual(['load'])
})

test('handle() that answers is named, and an endpoint answering is too', async () => {
  const early = traced(({ request, resolve }: any) => (new URL(request.url).pathname === '/early' ? new Response('no', { status: 401 }) : resolve()))
  const r = await early.call('/early')
  expect(r.status).toBe(401)
  expect(r.headers.get('x-clarusjs-answered-by')).toBe('handle src/server.ts')
  expect(early.seen[0]!.steps.map((s) => [s.step, s.answered])).toEqual([['handle', true]])

  const r2 = await early.call('/api/ping')
  expect(await r2.json()).toEqual({ pong: true })
  expect(r2.headers.get('x-clarusjs-answered-by')).toBe('endpoint src/pages/api/ping.ts')
  // handle() resolved: it is in the trace, not the answerer
  expect(early.seen[1]!.steps.map((s) => [s.step, s.answered])).toEqual([['endpoint', true], ['handle', false]])
})

test('without trace (a build), no step is recorded and no header is sent', async () => {
  const h = createHandler(pages, options(undefined))
  for (const path of ['/admin', '/moved', '/api/ping', '/']) {
    const r = await h.fetch(new Request(`https://x.test${path}`))
    expect(r.headers.has('server-timing'), path).toBe(false)
    expect(r.headers.has('x-clarusjs-answered-by'), path).toBe(false)
  }
})

test('#1996 a trace keeps the query\'s names, not its values (a reset token, an OAuth code)', () => {
  const sent: TraceRecord[] = []
  tracer((r) => sent.push(r))(new Request('http://x/auth/callback?code=SECRET&state=abc&flag'), new Response('ok'), [], 1)
  expect(sent[0]!.path).toBe('/auth/callback?code=…&state=…&flag')
  expect(JSON.stringify(sent)).not.toContain('SECRET')
})

test('#2010 a step file named beyond Latin-1 (café, 😀) is written to the headers escaped, not thrown on', () => {
  const sent: TraceRecord[] = []
  const steps = [{ step: 'render', file: 'src/pages/café 😀.tscl', ms: 1, answered: true }] as never
  const out = tracer((r) => sent.push(r))(new Request('http://x/caf%C3%A9'), new Response('ok'), steps, 1)
  expect(decodeURI(out.headers.get('x-clarusjs-answered-by')!)).toBe('render src/pages/café 😀.tscl')
  expect(out.headers.get('server-timing')).toContain('caf%C3%A9')
  expect(sent[0]!.steps[0]!.file).toBe('src/pages/café 😀.tscl') // the record keeps the name as it is
})
