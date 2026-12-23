// @vitest-environment happy-dom
// #1106: action(fn, { optimistic: { key, update } }): the cached entry changes at once; once the last edit of the key
// settles, the server's answer wins (the key is fetched again), or, when every edit since the last confirmed value
// failed, that value comes back without a request. A failure never undoes another edit still in flight.
import { expect, test } from 'vitest'
import { action, resource } from '../../src/fetch/index.ts'
import { deferred, flush } from './helpers.ts'

let n = 0
const uniq = () => `likes-${++n}`

function setup() {
  const name = uniq()
  let server = 10
  let fetches = 0
  const r = resource(async () => { fetches++; return server }, { key: () => [name] })
  const calls: ReturnType<typeof deferred<void>>[] = []
  const like = action(async (by: number) => { const d = deferred<void>(); calls.push(d); await d.promise; server += by }, {
    optimistic: { key: [name], update: (current: number | undefined, by) => (current ?? 0) + by },
  })
  return { r, like, calls, fetches: () => fetches, setServer: (v: number) => { server = v } }
}

test('the entry changes at once; on success the key is fetched again and the server\'s answer wins', async () => {
  const { r, like, calls, fetches, setServer } = setup()
  await flush()
  expect(r.value).toBe(10)
  const p = like.run(1)
  expect(r.value).toBe(11)
  setServer(20) // someone else liked it too
  calls[0]!.resolve()
  await p
  await flush()
  expect(r.value).toBe(21)
  expect(fetches()).toBe(2)
})

test('a lone failure restores the last confirmed value, with no request', async () => {
  const { r, like, calls, fetches } = setup()
  await flush()
  const p = like.run(1)
  expect(r.value).toBe(11)
  calls[0]!.reject(new Error('offline'))
  await p
  await flush()
  expect(r.value).toBe(10)
  expect(fetches()).toBe(1)
})

test('overlapping edits, the first failing: the second\'s value stays until it settles, then the server\'s', async () => {
  const { r, like, calls, fetches } = setup()
  await flush()
  const a = like.run(1)
  const b = like.run(2)
  expect(r.value).toBe(13)
  calls[0]!.reject(new Error('offline'))
  await a
  await flush()
  expect(r.value).toBe(13) // not rolled back over the edit still in flight
  expect(fetches()).toBe(1)
  calls[1]!.resolve()
  await b
  await flush()
  expect(r.value).toBe(12) // the server's: only the second edit happened
  expect(fetches()).toBe(2)
})

test('overlapping edits, both failing: the confirmed value comes back once both have settled', async () => {
  const { r, like, calls, fetches } = setup()
  await flush()
  const a = like.run(1)
  const b = like.run(2)
  calls[1]!.reject(new Error('offline'))
  await b
  expect(r.value).toBe(13)
  calls[0]!.reject(new Error('offline'))
  await a
  await flush()
  expect(r.value).toBe(10)
  expect(fetches()).toBe(1)
})

test('key may be a function of the input', async () => {
  const name = uniq()
  const r = resource(async () => 1, { key: () => [name, 'a'] })
  await flush()
  const set = action(async () => { throw new Error('no') }, { optimistic: { key: (id: string) => [name, id], update: () => 99 } })
  const p = set.run('a')
  expect(r.value).toBe(99)
  await p
  await flush()
  expect(r.value).toBe(1)
})
