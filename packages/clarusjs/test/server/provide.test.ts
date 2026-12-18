// Values plugins provide (experimental): the server app (once per process) and each request's locals, read anywhere
// on the server through app and useLocals(). Each value is made on first read and kept.
import { expect, test } from 'vitest'
import { app, createHandler, useLocals, type Handle } from '../../src/server/handler.ts'

const page = async () => ({ render: () => '<html><head></head><body><p>ok</p></body></html>' })
const handlerWith = (read: () => void, options: Record<string, unknown> = {}) => createHandler({ '/src/pages/index.tscl': page }, {
  data: { '/src/pages/index.load.ts': async () => ({ load: () => { read(); return {} } }) },
  modes: { '/': 'server' },
  ...options,
})
const get = (h: { fetch(r: Request): Promise<Response> }) => h.fetch(new Request('http://x/'))

test('app: a value is made on first read, once for the process', async () => {
  let made = 0
  const seen: unknown[] = []
  const h = handlerWith(() => seen.push((app as Record<string, unknown>).db), { providers: { server: [['clarusjs-db', { db: () => ({ pool: ++made }) }]] } })
  expect(made).toBe(0) // nothing read yet
  await get(h); await get(h)
  expect(made).toBe(1)
  expect(seen).toEqual([{ pool: 1 }, { pool: 1 }])
})

test('useLocals(): a request value, made per request on first read; handle() and load() see the same object', async () => {
  let made = 0
  const seen: unknown[] = []
  const handle: Handle = ({ resolve }) => { seen.push((useLocals() as Record<string, unknown>).visit); return resolve() }
  const h = handlerWith(() => seen.push((useLocals() as Record<string, unknown>).visit), {
    hooks: { handle }, providers: { request: [['clarusjs-visits', { visit: ({ request }: { request: Request }) => `${new URL(request.url).pathname}#${++made}` }]] },
  })
  await get(h); await get(h)
  expect(seen).toEqual(['/#1', '/#1', '/#2', '/#2'])
})

test('useLocals(): concurrent requests each see their own values', async () => {
  const seen: string[] = []
  let n = 0
  const h = createHandler({ '/src/pages/index.tscl': page }, {
    modes: { '/': 'server' },
    data: { '/src/pages/index.load.ts': async () => ({ load: async () => {
      const mine = (useLocals() as Record<string, string>).id
      await new Promise((r) => setTimeout(r, mine === 'a' ? 30 : 0))
      seen.push(`${mine}=${(useLocals() as Record<string, string>).id}`)
      return {}
    } }) },
    providers: { request: [['clarusjs-ids', { id: () => (n++ === 0 ? 'a' : 'b') }]] },
  })
  await Promise.all([get(h), get(h)])
  expect(seen.sort()).toEqual(['a=a', 'b=b'])
})

test("handle() can set a key a plugin provides: its value wins for that request; a value nobody reads isn't made", async () => {
  let made = 0
  const seen: unknown[] = []
  const h = handlerWith(() => seen.push((useLocals() as Record<string, unknown>).user), {
    hooks: { handle: (({ locals, resolve }) => { (locals as Record<string, unknown>).user = 'ann'; return resolve() }) as Handle },
    providers: { request: [['clarusjs-auth', { user: () => { made++; return 'guest' }, unread: () => { made++; return 1 } }]] },
  })
  await get(h)
  expect(seen).toEqual(['ann'])
  expect(made).toBe(0)
})

test('useLocals() outside a request is an error', () => {
  expect(() => useLocals()).toThrow('clarusjs: useLocals() was called outside a request')
})

test('two plugins providing the same key fail when the handler is made, naming both', () => {
  expect(() => createHandler({}, { providers: { server: [['clarusjs-a', { db: () => 1 }], ['clarusjs-b', { db: () => 2 }]] } }))
    .toThrow('clarusjs: clarusjs-a and clarusjs-b both provide app.db')
  expect(() => createHandler({}, { providers: { request: [['clarusjs-a', { user: () => 1 }], ['clarusjs-b', { user: () => 2 }]] } }))
    .toThrow('clarusjs: clarusjs-a and clarusjs-b both provide locals.user')
})

test("a later handler's makers replace an earlier one's (dev reload), made again on first read", async () => {
  const seen: unknown[] = []
  const read = () => seen.push((app as Record<string, unknown>).version)
  await get(handlerWith(read, { providers: { server: [['clarusjs-v', { version: () => 1 }]] } }))
  await get(handlerWith(read, { providers: { server: [['clarusjs-v', { version: () => 2 }]] } }))
  expect(seen).toEqual([1, 2])
})

test('a maker that throws: the error names the plugin and the key', async () => {
  const errors: string[] = []
  const h = handlerWith(() => (useLocals() as Record<string, unknown>).broken, {
    hooks: { handleError: ({ error }: { error: unknown }) => { errors.push((error as Error).message) } },
    providers: { request: [['clarusjs-x', { broken: () => { throw new Error('no connection') } }]] },
  })
  expect((await get(h)).status).toBe(500)
  expect(errors[0]).toBe('clarusjs-x: locals.broken: no connection')
})
