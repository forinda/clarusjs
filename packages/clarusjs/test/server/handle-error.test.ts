// #896: handleError() in src/server.ts hears every unexpected server error (to report it), and never changes what the
// visitor gets: the generic 500, with nothing of the error in it.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler, type HandleError } from '../../src/server/handler.ts'

const ok = async () => ({ render: () => '<html><head><title>Ok</title></head><body><p>ok</p></body></html>' })
const boom = () => { throw new Error('secret detail') }
const log = vi.spyOn(console, 'error').mockImplementation(() => {})
afterEach(() => log.mockClear())

test('it gets the error, the request and its locals for a failing load(), render, guard, endpoint and handle()', async () => {
  const seen: [string, string, unknown][] = []
  const handleError: HandleError = ({ error, request, locals }) => { seen.push([new URL(request.url).pathname, (error as Error).message, locals]) }
  const pages = { '/src/pages/data.tscl': ok, '/src/pages/broken.tscl': async () => ({ render: boom }), '/src/pages/admin/index.tscl': ok }
  const h = createHandler(pages, {
    modes: { '/data': 'server', '/broken': 'server', '/admin': 'server' },
    data: { '/src/pages/data.load.ts': async () => ({ load: boom }) },
    guards: { '/src/pages/admin/+guard.ts': async () => ({ guard: boom }) },
    endpoints: { '/src/pages/api/x.ts': async () => ({ GET: boom }) },
    hooks: { handle: ({ locals }: any) => { locals.user = 'ann' }, handleError },
  })
  for (const path of ['/data', '/broken', '/admin', '/api/x']) {
    const res = await h.fetch(new Request(`http://x${path}`))
    expect(res.status, path).toBe(500)
    expect(await res.text(), path).not.toContain('secret')
  }
  expect(seen.map(([p]) => p)).toEqual(['/data', '/broken', '/admin', '/api/x'])
  expect(seen.every(([, message, locals]) => message.includes('secret detail') && (locals as { user: string }).user === 'ann')).toBe(true)

  const failing = createHandler({ '/src/pages/data.tscl': ok }, { hooks: { handle: boom, handleError } })
  expect((await failing.fetch(new Request('http://x/data'))).status).toBe(500)
  expect(seen.at(-1)!.slice(0, 2)).toEqual(['/data', 'secret detail'])
})

test('it is awaited, and an error it throws is logged without changing the answer', async () => {
  let done = false
  const slow = createHandler({ '/src/pages/data.tscl': ok }, { hooks: { handle: boom, handleError: async () => { await new Promise((r) => setTimeout(r, 5)); done = true } } })
  await slow.fetch(new Request('http://x/data'))
  expect(done).toBe(true)
  const h = createHandler({ '/src/pages/data.tscl': ok }, { hooks: { handle: boom, handleError: () => { throw new Error('reporter down') } } })
  const res = await h.fetch(new Request('http://x/data'))
  expect([res.status, await res.text()]).toEqual([500, 'Internal Server Error'])
  expect(log).toHaveBeenCalledWith('[clarusjs] src/server.ts: handleError() failed', expect.objectContaining({ message: 'reporter down' }))
})

test('in development it runs too, then the error is thrown for the dev server to show', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': ok }, { dev: true, modes: { '/data': 'server' }, data: { '/src/pages/data.load.ts': async () => ({ load: boom }) }, hooks: { handleError: ({ error }) => { seen.push(error) } } })
  await expect(h.fetch(new Request('http://x/data'))).rejects.toThrow('secret detail')
  expect(seen).toHaveLength(1)
})

test('a 404 is not an error', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': ok }, { hooks: { handleError: ({ error }) => { seen.push(error) } } })
  expect((await h.fetch(new Request('http://x/missing'))).status).toBe(404)
  expect(seen).toEqual([])
})

test('an error that comes up through handle()\'s resolve() is heard once', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': ok }, { dev: true, modes: { '/data': 'server' }, data: { '/src/pages/data.load.ts': async () => ({ load: boom }) }, hooks: { handle: ({ resolve }) => resolve(), handleError: ({ error }) => { seen.push(error) } } })
  await expect(h.fetch(new Request('http://x/data'))).rejects.toThrow('secret detail')
  expect(seen).toHaveLength(1)
})

test('an endpoint module that fails to import answers the 500, logged once with its stack, and is heard (#1050)', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': ok }, { endpoints: { '/src/pages/api/x.ts': async () => boom() }, hooks: { handleError: ({ error }) => { seen.push(error) } } })
  const res = await h.fetch(new Request('http://x/api/x'))
  expect([res.status, await res.text()]).toEqual([500, 'Internal Server Error'])
  expect(seen).toHaveLength(1)
  expect(log).toHaveBeenCalledTimes(1)
  expect(log.mock.calls[0]![1]).toMatchObject({ message: 'secret detail', stack: expect.any(String) })
})

test('a page module that fails to import answers the 500 and is heard', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': async () => boom() }, { hooks: { handleError: ({ error }) => { seen.push(error) } } })
  const res = await h.fetch(new Request('http://x/data'))
  expect([res.status, await res.text()]).toEqual([500, 'Internal Server Error'])
  expect(seen).toHaveLength(1)
  expect(log).toHaveBeenCalledTimes(1)
})

test('a page\'s .load.ts that fails to import answers the 500 and is heard, for a static and a dynamic route', async () => {
  const seen: unknown[] = []
  const h = createHandler({ '/src/pages/data.tscl': ok, '/src/pages/item/[id].tscl': ok }, {
    modes: { '/data': 'server' },
    data: { '/src/pages/data.load.ts': async () => boom(), '/src/pages/item/[id].load.ts': async () => boom() },
    hooks: { handleError: ({ error }) => { seen.push(error) } },
  })
  for (const path of ['/data', '/item/1']) {
    const res = await h.fetch(new Request(`http://x${path}`))
    expect([res.status, await res.text()], path).toEqual([500, 'Internal Server Error'])
  }
  expect(seen).toHaveLength(2)
})

test('a dynamic route\'s .load.ts that fails to import once is imported again on the next request', async () => {
  let tries = 0
  const h = createHandler({ '/src/pages/item/[id].tscl': ok }, {
    data: { '/src/pages/item/[id].load.ts': async () => (++tries === 1 ? boom() : { entries: () => [{ id: '1' }] }) },
  })
  expect((await h.fetch(new Request('http://x/item/1'))).status).toBe(500)
  expect((await h.fetch(new Request('http://x/item/1'))).status).toBe(200)
})
