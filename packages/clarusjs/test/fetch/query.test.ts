// @vitest-environment happy-dom
// #838 P1, P2: clarusjs/fetch/cache: a query defined once (key and fetcher) for every island, and a path setter.
import { expect, expectTypeOf, test, vi } from 'vitest'
import { query, setIn } from '../../src/fetch/cache.ts'
import { setData } from '../../src/fetch/index.ts'
import { state } from '../../src/runtime/index.ts'
import { flush } from './helpers.ts'

type User = { id: number; name: string; tags: string[] }

test('query(): one name and fetcher of params, keys [name, params]; resource, prefetch, setData, invalidate by params, typed', async () => {
  const f = vi.fn((id: number, { signal }: { signal: AbortSignal }) => Promise.resolve<User>({ id, name: `u${id}`, tags: [] }))
  const user = query('q-user', f, { stale: 30_000 })
  // An inline fetcher: its params typed by the annotation, its ctx by query()
  const inline = query('q-inline', (id: number, { signal }) => (expectTypeOf(signal).toEqualTypeOf<AbortSignal>(), Promise.resolve(id * 2)))
  expectTypeOf(inline.resource(() => 1).value).toEqualTypeOf<number | undefined>()
  const id = state(1)
  const r = user.resource(() => id.get())
  await flush()
  expect(r.value).toEqual({ id: 1, name: 'u1', tags: [] })
  expect(f.mock.calls[0]![0]).toBe(1)
  expect(f.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal)
  expectTypeOf(r.value).toEqualTypeOf<User | undefined>()
  // a second resource of the same params shares the entry: no request
  const again = user.resource(() => 1)
  await flush()
  expect(f).toHaveBeenCalledTimes(1)
  expect(again.value).toBe(r.value)
  // prefetch the next, then show it with no request
  await user.prefetch(2)
  expect(f).toHaveBeenCalledTimes(2)
  id.set(2)
  await flush()
  expect(f).toHaveBeenCalledTimes(2)
  expect(r.value!.name).toBe('u2')
  // setData by params, typed
  user.setData(2, (u) => ({ ...u!, name: 'Ada' }))
  expect(r.value!.name).toBe('Ada')
  // invalidate one (`again` shows 1: one request), then every answer of the query (1 and 2)
  user.invalidate(1)
  await flush()
  expect(f).toHaveBeenCalledTimes(3)
  expect(f.mock.calls[2]![0]).toBe(1)
  user.invalidate()
  await flush()
  expect(f).toHaveBeenCalledTimes(5)
  // no params yet: no request
  const none = user.resource(() => null)
  await flush()
  expect(none.value).toBeUndefined()
  expect(f).toHaveBeenCalledTimes(5)
  // object params: one key whatever their order
  const list = query('q-list', (p: { page: number; q: string }) => Promise.resolve(`${p.q}${p.page}`))
  await list.prefetch({ page: 1, q: 'a' })
  expect(list.resource(() => ({ q: 'a', page: 1 })).value).toBe('a1')
})

test('setIn(): changes one place of a cached value, copying only along its path', async () => {
  setData(['q-doc'] as never, { user: { name: 'a', tags: ['x'] }, rows: [{ id: 1 }, { id: 2 }] })
  const before = (await new Promise<any>((done) => { const r = query('q-doc', () => undefined as any).resource(() => undefined as never); setTimeout(() => done(r.value)) }))
  setIn(['q-doc'] as never, ['rows', 1, 'id'], 20)
  const after = await new Promise<any>((done) => { const r = query('q-doc', () => undefined as any).resource(() => undefined as never); setTimeout(() => done(r.value)) })
  expect(after.rows[1].id).toBe(20)
  expect(after).not.toBe(before)
  expect(after.rows).not.toBe(before.rows)
  expect(after.rows[0]).toBe(before.rows[0]) // off the path: the same objects
  expect(after.user).toBe(before.user)
  expect(before.rows[1].id).toBe(2) // the old value untouched
  // a function of the current value at that place
  setIn(['q-doc'] as never, ['user', 'tags'], (tags: string[]) => [...tags, 'y'])
  const last = await new Promise<any>((done) => { const r = query('q-doc', () => undefined as any).resource(() => undefined as never); setTimeout(() => done(r.value)) })
  expect(last.user.tags).toEqual(['x', 'y'])
})

test('setIn(): a "__proto__" step is a key of the data, never a prototype', async () => {
  setData(['q-proto'] as never, {})
  setIn(['q-proto'] as never, ['__proto__', 'polluted'], 1)
  expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  const v = await new Promise<any>((done) => { const r = query('q-proto', () => undefined as any).resource(() => undefined as never); setTimeout(() => done(r.value)) })
  expect(Object.getPrototypeOf(v)).toBe(Object.prototype)
  expect(Object.hasOwn(v, '__proto__')).toBe(true)
})

test('review: a retry asks for the params its request started with, never the ones read later', async () => {
  const asked: number[] = []
  const id = state(1)
  let fail = true
  const user = query('q-retry', (n: number) => { asked.push(n); if (fail) { fail = false; id.set(2); return Promise.reject(new Error('503')) } return Promise.resolve(`u${n}`) }, { retry: { count: 1, delay: () => 0 } })
  const r = user.resource(() => id.get()) // starts 1's request
  const held = user.resource(() => 1) // keeps it going when r moves to 2
  for (let i = 0; i < 6; i++) await flush()
  expect(held.value).toBe('u1') // the retry of 1's request asked for 1, not 2
  expect(r.value).toBe('u2')
  expect(asked.filter((n) => n === 1).length).toBeGreaterThanOrEqual(2)
})

test('review: setIn() changes an array\'s length like any key', async () => {
  setData(['q-len'] as never, { rows: [1, 2] })
  setIn(['q-len'] as never, ['rows', 'length'], 0)
  const v = await new Promise<any>((done) => { const r = query('q-len', () => undefined as any).resource(() => undefined as never); setTimeout(() => done(r.value)) })
  expect(v.rows).toEqual([])
})

test('review: a sync false or null answer is an answer, as prefetch() stores it', async () => {
  const flag = query('q-flag', (_id: number) => false)
  const r = flag.resource(() => 1)
  await flush()
  expect(r.value).toBe(false)
})
