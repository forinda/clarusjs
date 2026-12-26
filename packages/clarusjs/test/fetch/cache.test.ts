// @vitest-environment happy-dom
// #287: a keyed result cache: seen keys make no request; invalidate by prefix; setData, prefetch; unused entries go.
import { afterEach, expect, test, vi } from 'vitest'
import { invalidate, prefetch, resource, setData } from '../../src/fetch/index.ts'
import { scope, state } from '../../src/runtime/index.ts'
import { deferred, flush } from './helpers.ts'

afterEach(() => vi.useRealTimers())
let n = 0
const uniq = () => `k${n++}` // each test its own key names: the cache is module-level

test('a seen key is served from the cache: no request', async () => {
  const name = uniq()
  const page = state(1)
  const f = vi.fn(() => Promise.resolve(`page ${page.get()} #${f.mock.calls.length}`))
  const r = resource(f, { key: () => [name, { page: page.get() }] })
  await flush()
  page.set(2)
  await flush()
  page.set(1)
  await flush()
  expect(f).toHaveBeenCalledTimes(2)
  expect(r.value).toBe('page 1 #1')
})

test('key objects in any property order are one entry', async () => {
  const name = uniq()
  const f = vi.fn(() => Promise.resolve(1))
  resource(f, { key: () => [name, { a: 1, b: 2 }] })
  await flush()
  const g = vi.fn(() => Promise.resolve(2))
  const r = resource(g, { key: () => [name, { b: 2, a: 1 }] })
  await flush()
  expect(g).not.toHaveBeenCalled()
  expect(r.value).toBe(1)
})

test('stale: after stale ms a cached key fetches again; stale: 0 always fetches', async () => {
  vi.useFakeTimers()
  const name = uniq()
  const page = state(1)
  const f = vi.fn(() => Promise.resolve(page.get()))
  resource(f, { key: () => [name, page.get()], stale: 1000 })
  await vi.advanceTimersByTimeAsync(0)
  page.set(2); await vi.advanceTimersByTimeAsync(0)
  page.set(1); await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(2) // page 1 still fresh
  await vi.advanceTimersByTimeAsync(1000)
  page.set(2); await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(3) // page 2 is older than 1 s
  const always = uniq()
  const g = vi.fn(() => Promise.resolve(1))
  resource(g, { key: () => [always], stale: 0 })
  resource(g, { key: () => [always], stale: 0 })
  await vi.advanceTimersByTimeAsync(0)
  resource(g, { key: () => [always], stale: 0 })
  await vi.advanceTimersByTimeAsync(0)
  expect(g).toHaveBeenCalledTimes(2) // the first two shared a request; the third fetched again
})

test('the previous value stays while a new key loads; loading is true', async () => {
  const name = uniq()
  const page = state(1)
  const second = deferred<string>()
  const r = resource(() => (page.get() === 1 ? Promise.resolve('one') : second.promise), { key: () => [name, page.get()] })
  await flush()
  page.set(2)
  expect(r).toMatchObject({ value: 'one', loading: true })
  second.resolve('two')
  await flush()
  expect(r).toMatchObject({ value: 'two', loading: false })
})

test('two resources with one key share a request and both get the answer, even if one moves on mid-request', async () => {
  const name = uniq()
  const answer = deferred<string>()
  const f = vi.fn(() => answer.promise)
  const where = state('shared')
  const a = resource(f, { key: () => [name, where.get()] })
  const b = resource(f, { key: () => [name, 'shared'] })
  expect(f).toHaveBeenCalledTimes(1)
  where.set('elsewhere') // a moves on (a second request, for its new key)
  answer.resolve('answer')
  await flush()
  expect(b.value).toBe('answer')
  expect(a.value).toBe('answer') // the same deferred answers a's new key too
})

test('invalidate(prefix): the visible resources refetch now; others on their next use; prefix matching is by element', async () => {
  const name = uniq()
  const page = state(1)
  let version = 1
  const f = vi.fn(() => Promise.resolve(`p${page.get()} v${version}`))
  const r = resource(f, { key: () => [name, { page: page.get() }] })
  await flush()
  page.set(2); await flush()
  const other = vi.fn(() => Promise.resolve('x'))
  resource(other, { key: () => [`${name}x`] })
  resource(other, { key: () => ['other', name] })
  await flush()
  version = 2
  invalidate([name])
  await flush()
  expect(f).toHaveBeenCalledTimes(3) // page 2 (visible) refetched
  expect(r.value).toBe('p2 v2')
  expect(other).toHaveBeenCalledTimes(2) // neither of the others matched
  page.set(1); await flush()
  expect(f).toHaveBeenCalledTimes(4) // page 1 was invalidated: fetched on its next use
  expect(r.value).toBe('p1 v2')
})

test('invalidate during a request: the old response isn\'t stored, the resource ends with fresh data', async () => {
  const name = uniq()
  const answers = [deferred<string>(), deferred<string>()]
  let i = 0
  const r = resource(() => answers[i++]!.promise, { key: () => [name] })
  invalidate([name]) // while the first request is in flight
  answers[1]!.resolve('fresh')
  await flush()
  answers[0]!.resolve('old')
  await flush()
  expect(r.value).toBe('fresh')
  const again = resource(() => Promise.resolve('should not fetch'), { key: () => [name] })
  await flush()
  expect(again.value).toBe('fresh') // the entry holds the fresh answer
})

test('setData(key, fn) updates the entry and the resources showing it; creates a missing entry; mutate() writes the entry', async () => {
  const name = uniq()
  const a = resource(() => Promise.resolve(['x']), { key: () => [name] })
  await flush()
  setData<string[]>([name], (prev) => [...(prev ?? []), 'y'])
  expect(a.value).toEqual(['x', 'y'])
  const fresh = uniq()
  setData([fresh], 'seeded')
  const b = resource(() => Promise.resolve('fetched'), { key: () => [fresh] })
  await flush()
  expect(b.value).toBe('seeded')
  b.mutate('mutated')
  const c = resource(() => Promise.resolve('fetched'), { key: () => [fresh] })
  await flush()
  expect(c.value).toBe('mutated')
})

test('prefetch(key, fetcher) fills the entry; a resource opening that key makes no request', async () => {
  const name = uniq()
  await prefetch([name, 2], () => Promise.resolve('page 2'))
  const f = vi.fn(() => Promise.resolve('fetched'))
  const r = resource(f, { key: () => [name, 2] })
  await flush()
  expect(f).not.toHaveBeenCalled()
  expect(r.value).toBe('page 2')
})

test('an entry nothing shows is dropped after keep (default 5 min); a user returning before that keeps it', async () => {
  vi.useFakeTimers()
  const name = uniq()
  const f = vi.fn(() => Promise.resolve(1))
  const open = () => scope(() => { resource(f, { key: () => [name] }) })
  open()() // shown, then its island goes
  await vi.advanceTimersByTimeAsync(4 * 60_000)
  const close = open() // back before 5 min: cached
  await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(1)
  close()
  await vi.advanceTimersByTimeAsync(5 * 60_000)
  open()
  await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(2) // dropped: fetched again
  const short = uniq()
  const g = vi.fn(() => Promise.resolve(1))
  scope(() => { resource(g, { key: () => [short], keep: 1000 }) })()
  await vi.advanceTimersByTimeAsync(1000)
  scope(() => { resource(g, { key: () => [short] }) })
  await vi.advanceTimersByTimeAsync(0)
  expect(g).toHaveBeenCalledTimes(2)
})

test('a falsy key is "not ready": no request, value kept', async () => {
  const name = uniq()
  const id = state<number | undefined>(1)
  const f = vi.fn(() => Promise.resolve(id.get()))
  const r = resource(f, { key: () => id.get() !== undefined && [name, id.get()] })
  await flush()
  id.set(undefined)
  await flush()
  expect(f).toHaveBeenCalledTimes(1)
  expect(r).toMatchObject({ value: 1, loading: false })
})

test('initial with key seeds the entry as fresh: no browser request', async () => {
  const name = uniq()
  const f = vi.fn(() => Promise.resolve('fetched'))
  const r = resource(f, { key: () => [name], initial: 'from load' })
  await flush()
  expect(f).not.toHaveBeenCalled()
  expect(r.value).toBe('from load')
})

test('#838: initial (what the server rendered now) replaces an older cached answer, in every resource showing it', async () => {
  const name = uniq()
  const f = vi.fn(() => Promise.resolve('fetched'))
  setData([name], 'old') // cached by an earlier visit
  const other = resource(f, { key: () => [name] })
  const r = resource(f, { key: () => [name], initial: 'fresh from load' })
  await flush()
  expect(f).not.toHaveBeenCalled()
  expect(r.value).toBe('fresh from load')
  expect(other.value).toBe('fresh from load')
})

test('an error isn\'t cached: the entry keeps its last value and the next use fetches', async () => {
  const name = uniq()
  let fail = false
  const f = vi.fn(() => (fail ? Promise.reject(new Error('down')) : Promise.resolve('ok')))
  const r = resource(f, { key: () => [name] })
  await flush()
  fail = true
  await r.refetch()
  expect(r).toMatchObject({ value: 'ok', error: expect.any(Error) })
  fail = false
  const again = resource(f, { key: () => [name] })
  await flush()
  expect(again.value).toBe('ok')
})

test('review P1: an unkeyed fetcher returning { hit } is just a value', async () => {
  const r = resource(() => ({ hit: 5, other: 1 }))
  await flush()
  expect(r.value).toEqual({ hit: 5, other: 1 })
})

test('review P2: a cached undefined doesn\'t crash; it\'s a hit like any value', async () => {
  const name = uniq()
  setData([name], undefined)
  const f = vi.fn(() => Promise.resolve(1))
  expect(() => resource(f, { key: () => [name] })).not.toThrow()
  await flush()
  expect(f).not.toHaveBeenCalled()
})

test('review P4: setData during a request wins in every resource, including the one that started the request', async () => {
  const name = uniq()
  const answer = deferred<string>()
  const a = resource(() => answer.promise, { key: () => [name] })
  setData([name], 'optimistic')
  answer.resolve('server, older')
  await flush()
  expect(a.value).toBe('optimistic')
})

test('review P5: two refetches on one key finishing out of order: the newest answer wins', async () => {
  const name = uniq()
  const answers = [deferred<string>(), deferred<string>(), deferred<string>()]
  let i = 0
  const r = resource(() => answers[i++]!.promise, { key: () => [name] })
  answers[0]!.resolve('first'); await flush()
  void r.refetch(); void r.refetch()
  answers[2]!.resolve('newest'); await flush()
  answers[1]!.resolve('older'); await flush()
  expect(r.value).toBe('newest')
})

test('review P3/P6: invalidate makes one request per key, not per resource; a later user never gets the discarded answer', async () => {
  const name = uniq()
  let version = 1
  const f = vi.fn(() => Promise.resolve(`v${version}`))
  const a = resource(f, { key: () => [name] })
  const b = resource(f, { key: () => [name] })
  await flush()
  version = 2
  invalidate([name])
  await flush()
  expect(f).toHaveBeenCalledTimes(2) // one for both
  expect([a.value, b.value]).toEqual(['v2', 'v2'])
  const lone = uniq()
  const slow = deferred<string>()
  const answers = [slow.promise, Promise.resolve('fresh')]
  let j = 0
  scope(() => { resource(() => answers[j++]!, { key: () => [lone] }) })() // starts a request, then its island goes
  invalidate([lone]) // no users now, a request in flight
  slow.resolve('discarded')
  const later = resource(() => answers[j++]!, { key: () => [lone] })
  await flush()
  expect(later.value).toBe('fresh')
})

test('review P7: a keyed fetcher\'s falsy result is "not ready": nothing cached, no loading', async () => {
  const name = uniq()
  const team = state<number | undefined>(undefined)
  const r = resource(() => team.get() !== undefined && Promise.resolve(team.get()), { key: () => [name] })
  expect(r.loading).toBe(false)
  await flush()
  const g = vi.fn(() => Promise.resolve('fetched'))
  const other = resource(g, { key: () => [name] })
  await flush()
  expect(g).toHaveBeenCalledTimes(1) // nothing was cached for the key
  expect(other.value).toBe('fetched')
})

test('review: keep follows the users still there, not the largest ever', async () => {
  vi.useFakeTimers()
  const name = uniq()
  const f = vi.fn(() => Promise.resolve(1))
  const long = scope(() => { resource(f, { key: () => [name], keep: 60_000 }) })
  const short = scope(() => { resource(f, { key: () => [name], keep: 1000 }) })
  await vi.advanceTimersByTimeAsync(0)
  long()
  short() // the last user's keep: 1 s
  await vi.advanceTimersByTimeAsync(1000)
  resource(f, { key: () => [name] })
  await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(2)
})

test('review: a key getter that throws is an error, also with initial', async () => {
  let r!: ReturnType<typeof resource<number>>
  expect(() => { r = resource(() => Promise.resolve(1), { key: () => { throw new Error('bad key') }, initial: 0 }) }).not.toThrow()
  await flush()
  expect((r.error as Error).message).toBe('bad key')
})

test('ready(): resolves with the first answer; rejects when the first run fails; at once when there is a value', async () => {
  const r = resource(() => new Promise<number>((res) => setTimeout(() => res(7), 5)))
  expect(await r.ready()).toBe(7)
  expect(await r.ready()).toBe(7)
  const bad = resource(() => Promise.reject(new Error('down')))
  await expect(bad.ready()).rejects.toThrow('down')
  const name = uniq()
  const page = state(1)
  const keyed = resource(() => Promise.resolve(page.get() * 10), { key: () => [name, page.get()] })
  expect(await keyed.ready()).toBe(10)
})

test('review: the same initial again (a second resource from the page load) keeps a refetch in flight', async () => {
  const name = uniq()
  const d = deferred<number>()
  const r = resource(() => d.promise, { key: () => [name], initial: 0 })
  await flush()
  const p = r.refetch()
  await flush()
  const again = resource(() => Promise.resolve(-1), { key: () => [name], initial: 0 })
  d.resolve(1)
  await p
  await flush()
  expect(r.value).toBe(1)
  expect(again.value).toBe(1)
})

test('review: an initial that JSON can\'t write (a BigInt) still replaces a different cached answer', async () => {
  const name = uniq()
  const first = resource(() => Promise.resolve(0n), { key: () => [name], initial: 1n })
  await flush()
  expect(first.value).toBe(1n)
  const next = resource(() => Promise.resolve(0n), { key: () => [name], initial: 2n })
  await flush()
  expect(next.value).toBe(2n)
  expect(first.value).toBe(2n)
  // The same BigInt again changes nothing
  resource(() => Promise.resolve(0n), { key: () => [name], initial: 2n })
  await flush()
  expect(first.value).toBe(2n)
})

test('review: a different Map (or Set, or BigInt inside data) as initial replaces the cached one; an equal one changes nothing', async () => {
  const name = uniq()
  const first = resource(() => Promise.resolve(new Map()), { key: () => [name], initial: new Map([['count', 1]]) })
  await flush()
  const next = resource(() => Promise.resolve(new Map()), { key: () => [name], initial: new Map([['count', 2]]) })
  await flush()
  expect(next.value).toEqual(new Map([['count', 2]]))
  expect(first.value).toEqual(new Map([['count', 2]]))
  const shown = first.value
  resource(() => Promise.resolve(new Map()), { key: () => [name], initial: new Map([['count', 2]]) })
  await flush()
  expect(first.value).toBe(shown) // the same data again: the cached one stays
  const other = uniq()
  const s = resource(() => Promise.resolve({}), { key: () => [other], initial: { tags: new Set(['a']), n: 1n } })
  await flush()
  resource(() => Promise.resolve({}), { key: () => [other], initial: { tags: new Set(['b']), n: 1n } })
  await flush()
  expect(s.value).toEqual({ tags: new Set(['b']), n: 1n })
  const kept = s.value
  resource(() => Promise.resolve({}), { key: () => [other], initial: { tags: new Set(['b']), n: 1n } })
  await flush()
  expect(s.value).toBe(kept)
})

test('review: initial data JSON writes alike (NaN and null, -0 and 0, undefined, a Date and its ISO string) still replaces the cached one; the same again keeps a refetch', async () => {
  const pairs: [unknown, unknown][] = [
    [new Map([['count', null]]), new Map([['count', NaN]])],
    [{ n: null }, { n: Infinity }],
    [{ n: Infinity }, { n: -Infinity }],
    [[0], [-0]],
    [[null], [undefined]],
    [{}, { a: undefined }],
    [{ at: '2026-12-09T00:00:00.000Z' }, { at: new Date('2026-12-09T00:00:00.000Z') }],
  ]
  for (const [older, newer] of pairs) {
    const name = uniq()
    const first = resource(() => Promise.resolve(older), { key: () => [name], initial: older })
    await flush()
    const next = resource(() => Promise.resolve(older), { key: () => [name], initial: newer })
    await flush()
    expect(next.value, `${String(older)} then ${String(newer)}`).toBe(newer)
    expect(first.value).toBe(newer)
  }
  // An equal snapshot (NaN in it) again leaves a refetch in flight the newest
  const name = uniq()
  const d = deferred<Map<string, number>>()
  const r = resource(() => d.promise, { key: () => [name], initial: new Map([['count', NaN]]) })
  await flush()
  const p = r.refetch()
  await flush()
  resource(() => Promise.resolve(new Map()), { key: () => [name], initial: new Map([['count', NaN]]) })
  const answer = new Map([['count', 1]])
  d.resolve(answer)
  await p
  await flush()
  expect(r.value).toBe(answer)
})

test('review: an initial object with its own $cl key is not taken for a written-out Map', async () => {
  const name = uniq()
  const older: unknown = new Map([['count', 1]])
  const first = resource(() => Promise.resolve(older), { key: () => [name], initial: older })
  await flush()
  const newer = { $cl: ['m', ['count', 1]] }
  resource(() => Promise.resolve(older), { key: () => [name], initial: newer })
  await flush()
  expect(first.value).toBe(newer)
  const nested = { $cl: { $cl: ['o', []] } }
  resource(() => Promise.resolve(older), { key: () => [name], initial: nested })
  await flush()
  expect(first.value).toBe(nested)
})

test('#838·8: interval refetches of one key share the request in flight; refetch() still makes its own', async () => {
  vi.useFakeTimers()
  const name = uniq()
  const f = vi.fn(() => new Promise<number>((res) => setTimeout(() => res(f.mock.calls.length), 10)))
  const a = resource(f, { key: () => [name], refetch: { interval: 1000 } })
  resource(f, { key: () => [name], refetch: { interval: 1000 } })
  await vi.advanceTimersByTimeAsync(10)
  expect(f).toHaveBeenCalledTimes(1) // the first runs share a request
  await vi.advanceTimersByTimeAsync(1000)
  expect(f).toHaveBeenCalledTimes(2) // both intervals fired: one request
  await vi.advanceTimersByTimeAsync(10)
  void a.refetch()
  await vi.advanceTimersByTimeAsync(0)
  expect(f).toHaveBeenCalledTimes(3)
})

test('#868 C4: a keyed request is aborted when its last resource goes (dispose or a new key), not while another waits', async () => {
  const name = uniq()
  const signals: AbortSignal[] = []
  const f = vi.fn(({ signal }: { signal: AbortSignal }) => { signals.push(signal); return new Promise<number>(() => {}) })
  const where = state('one')
  const closeA = scope(() => { resource(f, { key: () => [name, 'shared'] }) })
  const closeB = scope(() => { resource(f, { key: () => [name, 'shared'] }) })
  expect(f).toHaveBeenCalledTimes(1)
  closeA()
  expect(signals[0]!.aborted).toBe(false) // b still waits for it
  closeB()
  expect(signals[0]!.aborted).toBe(true)
  // A new key: the old key's request goes with its last waiter.
  resource(f, { key: () => [name, where.get()] })
  where.set('two')
  expect(signals[1]!.aborted).toBe(true)
  expect(signals[2]!.aborted).toBe(false)
  // Asked again right after: a new request, not the aborted one.
  scope(() => { resource(f, { key: () => [name, 'shared'] }) })
  expect(f).toHaveBeenCalledTimes(4)
  expect(signals[3]!.aborted).toBe(false)
  // A prefetch waiting on a resource's request keeps it going.
  const p = uniq()
  const closeP = scope(() => { resource(f, { key: () => [p] }) })
  void prefetch([p], f)
  closeP()
  expect(f).toHaveBeenCalledTimes(5) // the prefetch joined the request
  expect(signals[4]!.aborted).toBe(false)
})

test('#1741 review: an abort listener that asks for the same key again starts a new request, not the aborted one', async () => {
  const name = uniq()
  const f = vi.fn(({ signal }: { signal: AbortSignal }) => {
    if (f.mock.calls.length === 1) {
      signal.addEventListener('abort', () => { again = resource(f, { key: () => [name] }) })
      return new Promise<string>(() => {})
    }
    return Promise.resolve('again')
  })
  let again: ReturnType<typeof resource<string>> | undefined
  const close = scope(() => { resource(f, { key: () => [name] }) })
  close()
  await flush()
  expect(f).toHaveBeenCalledTimes(2)
  expect(again!.error).toBeUndefined()
  expect(again!.value).toBe('again')
})

test('#1741 review: a prefetch answered from a fresh value leaves a refresh in flight abortable by the last resource', async () => {
  const name = uniq()
  const signals: AbortSignal[] = []
  const f = vi.fn(({ signal }: { signal: AbortSignal }) => { signals.push(signal); return signals.length === 1 ? Promise.resolve(1) : new Promise<number>(() => {}) })
  let r!: ReturnType<typeof resource<number>>
  const close = scope(() => { r = resource(f, { key: () => [name] }) })
  await flush()
  void r.refetch()
  await flush()
  expect(f).toHaveBeenCalledTimes(2)
  await prefetch([name], f) // fresh: answered at once, the refresh not joined
  expect(f).toHaveBeenCalledTimes(2)
  close()
  expect(signals[1]!.aborted).toBe(true)
})

test('#1748: invalidate() aborts the request in flight for the key; the value comes from the request after it', async () => {
  const name = uniq()
  const signals: AbortSignal[] = []
  const answers = [deferred<string>(), deferred<string>()]
  let i = 0
  const r = resource(({ signal }) => { signals.push(signal); return answers[i++]!.promise }, { key: () => [name] })
  invalidate([name]) // while the first request is in flight
  expect(signals).toHaveLength(2)
  expect(signals[0]!.aborted).toBe(true)
  expect(signals[1]!.aborted).toBe(false)
  answers[0]!.resolve('old') // a client that ignores its signal still can't land the old answer
  await flush()
  expect(r.value).toBe(undefined)
  expect(r.error).toBe(undefined)
  expect(r.loading).toBe(true)
  answers[1]!.resolve('fresh')
  await flush()
  expect([r.value, r.loading, r.error]).toEqual(['fresh', false, undefined])
})

test('#1748: invalidate() during a prefetch (no controller of its own) still makes a fresh request, and shows its answer', async () => {
  const name = uniq()
  const old = deferred<string>()
  void prefetch([name], () => old.promise)
  const f = vi.fn(() => Promise.resolve('fresh'))
  const r = resource(f, { key: () => [name] }) // joins the prefetch
  invalidate([name]) // while the prefetch is in flight
  old.resolve('old')
  await flush()
  expect(f).toHaveBeenCalledTimes(1)
  expect(r.value).toBe('fresh')
})

// #838·5: a refetch or setData keeps what didn't change, so rows and holes that read unchanged data don't update
test('structural sharing: an answer equal in part keeps the unchanged parts of the cached value, the same objects', async () => {
  const name = uniq()
  let answer: { rows: { id: number; name: string }[]; total: number } = { rows: [{ id: 1, name: 'a' }, { id: 2, name: 'b' }], total: 2 }
  const r = resource(() => Promise.resolve(structuredClone(answer)), { key: () => [name] })
  await flush()
  const first = r.value!
  answer = { rows: [{ id: 1, name: 'a' }, { id: 2, name: 'B' }], total: 2 }
  await r.refetch()
  const next = r.value!
  expect(next).not.toBe(first)
  expect(next.rows[0]).toBe(first.rows[0]) // unchanged row: the same object
  expect(next.rows[1]).not.toBe(first.rows[1])
  expect(next.rows[1]!.name).toBe('B')
  // an equal answer: the very same value
  await r.refetch()
  expect(r.value).toBe(next)
  // setData too, and what isn't plain data (a Date, a Map, a class) is taken as given
  const when = new Date(0)
  setData([name], { ...next, when })
  expect(r.value!.rows).toBe(next.rows)
  expect((r.value as unknown as { when: Date }).when).toBe(when)
})

test('review: structural sharing writes a "__proto__" key of the answer as data, never as the copy\'s prototype', async () => {
  const name = uniq()
  let answer = '{"rows":[{"id":1}],"n":1}'
  const r = resource(() => Promise.resolve(JSON.parse(answer)), { key: () => [name] })
  await flush()
  answer = '{"rows":[{"id":1}],"n":2,"__proto__":{"polluted":1}}'
  await r.refetch()
  const v = r.value as Record<string, unknown>
  expect(v.polluted).toBeUndefined()
  expect(Object.getPrototypeOf(v)).toBe(Object.prototype)
  expect(Object.hasOwn(v, '__proto__')).toBe(true) // kept, as data
  expect(v.n).toBe(2)
  // an inherited name is never read off the cached value
  answer = '{"rows":[{"id":1}],"n":2,"toString":1}'
  await r.refetch()
  expect((r.value as Record<string, unknown>).toString).toBe(1)
})

test('review: structural sharing keeps the new answer\'s array length (holes too), needs own keys, and survives cycles', async () => {
  const name = uniq()
  const r = resource<unknown>(() => new Promise<never>(() => {}), { key: () => [name] })
  setData([name], [])
  setData([name], Array(3))
  expect((r.value as unknown[]).length).toBe(3)
  setData([name], [{ id: 1 }])
  const row = (r.value as { id: number }[])[0]
  const holes = [{ id: 1 }] as ({ id: number } | undefined)[]
  holes.length = 3
  setData([name], holes)
  expect((r.value as unknown[]).length).toBe(3)
  expect((r.value as unknown[])[0]).toBe(row)
  setData([name], { a: 1, b: undefined })
  setData([name], { a: 1, c: undefined })
  expect(Object.keys(r.value as object)).toEqual(['a', 'c'])
  const a: Record<string, unknown> = {}; a.self = a
  const b: Record<string, unknown> = {}; b.self = b
  setData([name], a)
  setData([name], b)
  expect(r.value).toBe(b)
})

test('review: an Array subclass is taken as given, its class kept', async () => {
  class Rows<T> extends Array<T> { first() { return this[0] } }
  const name = uniq()
  const r = resource<unknown>(() => new Promise<never>(() => {}), { key: () => [name] })
  setData([name], Rows.of({ id: 1 }, { id: 2 }))
  setData([name], Rows.of({ id: 1 }, { id: 3 }))
  expect(r.value).toBeInstanceOf(Rows)
})
