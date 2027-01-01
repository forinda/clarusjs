// #2162: waitUntil() keeps work going after the answer is sent, as each host allows: Cloudflare's ctx, Netlify's
// context, Vercel's request context; on Node it's tracked, for clarusjs serve to wait for before it exits.
import { afterEach, expect, test, vi } from 'vitest'
import { createHandler, type Platform } from '../../src/server/handler.ts'
import { settled, waitUntil } from '../../src/server/wait-until.ts'

let finish!: () => void
let fail!: (err: Error) => void
const work = () => new Promise<void>((done, no) => { finish = done; fail = no })
const heard: unknown[] = []
const h = createHandler({}, {
  endpoints: { '/src/pages/api/signup.ts': async () => ({ POST: () => { waitUntil(work()); return new Response('ok') } }) },
  hooks: { handleError: ({ error }: { error: unknown }) => void heard.push(error) },
} as never)
const post = (platform?: Platform) => h.fetch(new Request('https://x.test/api/signup', { method: 'POST' }), platform)
const VERCEL = Symbol.for('@vercel/request-context')
afterEach(() => { delete (globalThis as Record<symbol, unknown>)[VERCEL]; heard.length = 0 })

test('Cloudflare: the work goes to ctx.waitUntil(), called on ctx', async () => {
  const ctx = { waitUntil: vi.fn(function (this: unknown, _work: Promise<unknown>) { expect(this).toBe(ctx) }) }
  const r = await post({ env: {}, ctx } as Platform)
  expect(await r.text()).toBe('ok')
  expect(ctx.waitUntil).toHaveBeenCalledOnce()
  expect(ctx.waitUntil.mock.calls[0]![0]).toBeInstanceOf(Promise)
  finish()
})

// clarusjs/server can be loaded twice (the app's import by name, the server entry's by path): the copy an endpoint
// calls still finds the request's host
test('a second copy of the module still hands the work to the host', async () => {
  const path = '../../src/server/wait-until.ts?copy'
  const copy = (await import(/* @vite-ignore */ path)) as typeof import('../../src/server/wait-until.ts')
  const twice = createHandler({}, {
    endpoints: { '/src/pages/api/later.ts': async () => ({ POST: () => { copy.waitUntil(work()); return new Response('ok') } }) },
  } as never)
  const ctx = { waitUntil: vi.fn() }
  await twice.fetch(new Request('https://x.test/api/later', { method: 'POST' }), { env: {}, ctx } as Platform)
  expect(ctx.waitUntil).toHaveBeenCalledOnce()
  finish()
})

test('Netlify: the work goes to the function\'s context.waitUntil()', async () => {
  const context = { waitUntil: vi.fn() }
  await post({ context } as Platform)
  expect(context.waitUntil).toHaveBeenCalledOnce()
  finish()
})

test('Vercel: the work goes to the request context @vercel/functions reads', async () => {
  const keeper = { waitUntil: vi.fn() }
  ;(globalThis as Record<symbol, unknown>)[VERCEL] = { get: () => keeper }
  await post()
  expect(keeper.waitUntil).toHaveBeenCalledOnce()
  finish()
})

test('Node: the work is tracked until it ends, and settled() waits for it', async () => {
  await post()
  let done = false
  const waiting = settled().then(() => { done = true })
  await new Promise((next) => setTimeout(next, 10))
  expect(done).toBe(false)
  finish()
  await waiting
  expect(done).toBe(true)
})

test('work that fails goes to handleError() and the log; settled() still resolves', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await post()
  const waiting = settled()
  fail(new Error('smtp down'))
  await waiting
  expect(heard).toEqual([expect.objectContaining({ message: 'smtp down' })])
  expect(log).toHaveBeenCalled()
  log.mockRestore()
})

test('outside a request it is still tracked; a value that is no Promise is refused', async () => {
  waitUntil(work())
  const waiting = settled()
  finish()
  await waiting
  expect(() => waitUntil('later' as never)).toThrow(/waitUntil\(\): a Promise, not string/)
})
