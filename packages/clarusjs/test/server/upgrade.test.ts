// #2162: a WebSocket upgrade an endpoint returns (Cloudflare's WebSocketPair: a 101 carrying `webSocket`; Deno's
// Deno.upgradeWebSocket(): a 101) reaches the host as that same Response. A copy loses the socket, and Node can't even
// make a 101, so these stand in with a 200 carrying `webSocket`, as the handler tells an upgrade by either.
import { expect, test, vi } from 'vitest'
import { createHandler } from '../../src/server/handler.ts'

const socket = { accept() {} }
const upgrade = () => Object.assign(new Response(null, { status: 200 }), { webSocket: socket })
const sent: Response[] = []
const answer = () => { const r = upgrade(); sent.push(r); return r }
const h = (hooks = {}) => createHandler({}, {
  endpoints: {
    '/src/pages/api/ws.ts': async () => ({ GET: answer }),
    '/src/pages/api/ws-cookie.ts': async () => ({ GET: ({ cookies }: any) => { cookies.set('seen', '1'); return answer() } }),
  },
  hooks,
} as never)
const ask = (handler: ReturnType<typeof h>, path: string) => handler.fetch(new Request(`https://x.test${path}`, { headers: { upgrade: 'websocket', connection: 'Upgrade', cookie: 'session=7', origin: 'https://x.test' } }))

test('an endpoint\'s upgrade is answered as it is', async () => {
  const r = await ask(h(), '/api/ws')
  expect(r).toBe(sent.at(-1))
  expect((r as Response & { webSocket?: unknown }).webSocket).toBe(socket)
})

test('a cookie set on an upgrade is written on it, not on a copy', async () => {
  const r = await ask(h(), '/api/ws-cookie')
  expect(r).toBe(sent.at(-1))
  expect(r.headers.get('set-cookie')).toMatch(/^seen=1;/)
})

test('an upgrade through handle()\'s resolve() stays itself', async () => {
  const r = await ask(h({ handle: ({ resolve }: any) => resolve() }), '/api/ws-cookie')
  expect(r).toBe(sent.at(-1))
  expect((r as Response & { webSocket?: unknown }).webSocket).toBe(socket)
})

test('an upgrade whose headers can\'t change keeps its socket, and its cookie is reported', async () => {
  const heard: unknown[] = []
  const locked = createHandler({}, {
    endpoints: { '/src/pages/api/ws.ts': async () => ({ GET: ({ cookies }: any) => {
      cookies.set('seen', '1')
      const r = upgrade()
      Object.defineProperty(r, 'headers', { value: new Proxy(new Headers(), { get: (t, k) => (k === 'append' || k === 'set' ? () => { throw new TypeError('immutable') } : Reflect.get(t, k).bind?.(t) ?? Reflect.get(t, k)) }) })
      sent.push(r)
      return r
    } }) },
    hooks: { handleError: ({ error }: { error: unknown }) => void heard.push(error) },
  } as never)
  const r = await ask(locked, '/api/ws')
  expect(r).toBe(sent.at(-1))
  expect(String(heard[0])).toMatch(/cookie.*upgrade/i)
})

test('with no handleError hook, the lost cookie still reaches the log', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  try {
    const locked = createHandler({}, {
      endpoints: { '/src/pages/api/ws.ts': async () => ({ GET: ({ cookies }: any) => {
        cookies.set('seen', '1')
        const r = upgrade()
        Object.defineProperty(r, 'headers', { value: new Proxy(new Headers(), { get: (t, k) => (k === 'append' || k === 'set' ? () => { throw new TypeError('immutable') } : Reflect.get(t, k).bind?.(t) ?? Reflect.get(t, k)) }) })
        return r
      } }) },
    } as never)
    await ask(locked, '/api/ws')
    expect(log.mock.calls.map((c) => c.map(String).join(' ')).join('\n')).toMatch(/cookie.*upgrade/i)
  } finally { log.mockRestore() }
})

// A browser opens a WebSocket from any page, with the visitor's cookies and no CORS check: the upgrade is checked as a
// write is, so another site can't talk to the visitor's session through it.
test('a WebSocket upgrade from another site is refused, as a write is; from this site, or a script without cookies, it goes on', async () => {
  const handler = h()
  const upgradeFrom = (headers: Record<string, string>) => handler.fetch(new Request('https://x.test/api/ws', { headers: { upgrade: 'websocket', connection: 'Upgrade', ...headers } }))
  expect((await upgradeFrom({ origin: 'https://evil.test', cookie: 'session=7' })).status).toBe(403)
  expect((await upgradeFrom({ origin: 'https://evil.test' })).status).toBe(403)
  expect((await upgradeFrom({ cookie: 'session=7' })).status).toBe(403) // cookies, and nothing says where it came from
  expect(await upgradeFrom({ origin: 'https://x.test', cookie: 'session=7' })).toBe(sent.at(-1))
  expect(await upgradeFrom({})).toBe(sent.at(-1))
  // A plain GET stays a read, from anywhere
  expect((await handler.fetch(new Request('https://x.test/api/ws', { headers: { origin: 'https://evil.test' } }))).status).toBe(200)
})

test('an endpoint that opts out with csrf = false takes upgrades from anywhere', async () => {
  const open = createHandler({}, { endpoints: { '/src/pages/api/ws.ts': async () => ({ csrf: false, GET: answer }) } } as never)
  const r = await open.fetch(new Request('https://x.test/api/ws', { headers: { upgrade: 'websocket', origin: 'https://other.test', cookie: 'a=1' } }))
  expect(r).toBe(sent.at(-1))
})
