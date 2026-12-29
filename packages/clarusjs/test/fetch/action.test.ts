// @vitest-environment happy-dom
// #429: action(): a one-off async call (delete, save, like) with pending, error and result; run() never rejects,
// runAsync() does; a call with an equal input while one runs joins it (no double submit) or, with concurrency: 'latest', replaces it.
import { afterEach, expect, test, vi } from 'vitest'
import { action, configure, resource, type Action } from '../../src/fetch/index.ts'
import { effect, scope } from '../../src/runtime/index.ts'
import { deferred, flush } from './helpers.ts'

afterEach(() => configure({}))
const abortable = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))

test('run(input): pending while it runs, then result; the function gets the input and a signal', async () => {
  const fn = vi.fn(async (id: number, { signal }: { signal: AbortSignal }) => { expect(signal).toBeInstanceOf(AbortSignal); return id * 2 })
  const a = action(fn)
  expect(a).toMatchObject({ pending: false, error: undefined, result: undefined })
  const p = a.run(21)
  expect(a.pending).toBe(true)
  expect(await p).toBe(42)
  expect(a).toMatchObject({ pending: false, error: undefined, result: 42 })
  expect(fn.mock.calls[0]![0]).toBe(21)
})

test('a failure: run() resolves undefined (never rejects) and error holds it; runAsync() rejects with it', async () => {
  const a = action(async () => { throw new Error('nope') })
  expect(await a.run()).toBeUndefined()
  expect(a).toMatchObject({ pending: false, error: { message: 'nope' } })
  await expect(a.runAsync()).rejects.toThrow('nope')
  expect(a.error).toMatchObject({ message: 'nope' })
})

test('the next call clears the last error; result stays until a new success', async () => {
  let fail = true
  const a = action(async (n: number) => { if (fail) throw new Error('x'); return n })
  fail = false
  await a.run(1)
  fail = true
  await a.run(2)
  expect(a).toMatchObject({ result: 1, error: { message: 'x' } })
  fail = false
  const p = a.run(3)
  expect(a.error).toBeUndefined()
  await p
  expect(a.result).toBe(3)
})

test('a call while one runs joins it: one request, the same answer (no double submit)', async () => {
  const d = deferred<string>()
  const fn = vi.fn(() => d.promise)
  const a = action(fn)
  const p1 = a.run()
  const p2 = a.run()
  d.resolve('done')
  expect(await Promise.all([p1, p2])).toEqual(['done', 'done'])
  expect(fn).toHaveBeenCalledTimes(1)
})

test('#838: a call with a different input runs too (it is not joined and dropped); an equal input still joins', async () => {
  const fn = vi.fn(async (input: { id: number }) => { await new Promise((done) => setTimeout(done, 5)); return `deleted ${input.id}` })
  const remove = action(fn)
  const [a, b, c] = [remove.run({ id: 1 }), remove.run({ id: 2 }), remove.run({ id: 1 })]
  expect(remove.pending).toBe(true)
  expect(await Promise.all([a, b, c])).toEqual(['deleted 1', 'deleted 2', 'deleted 1'])
  expect(fn.mock.calls.map((call) => call[0])).toEqual([{ id: 1 }, { id: 2 }])
  expect(remove.pending).toBe(false)
})

test('#838: pending stays true until every call in flight has settled; abort() cancels them all', async () => {
  const d1 = deferred<string>()
  const d2 = deferred<string>()
  const a = action((n: number) => (n === 1 ? d1.promise : d2.promise))
  const p1 = a.run(1)
  const p2 = a.run(2)
  d1.resolve('one')
  expect(await p1).toBe('one')
  expect(a.pending).toBe(true)
  d2.resolve('two')
  expect(await p2).toBe('two')
  expect(a).toMatchObject({ pending: false, result: 'two' })
  const p3 = a.runAsync(3)
  const p4 = a.runAsync(4)
  a.abort()
  await expect(p3).rejects.toMatchObject({ name: 'AbortError' })
  await expect(p4).rejects.toMatchObject({ name: 'AbortError' })
  expect(a.pending).toBe(false)
})

test('#838: an input that is not JSON (a cycle) still runs, and joins only a call with the same object', async () => {
  const fn = vi.fn(async (o: { self?: unknown }) => o)
  const a = action(fn)
  const x: { self?: unknown } = {}
  x.self = x
  const [p1, p2, p3] = [a.run(x), a.run(x), a.run({})]
  expect(await p1).toBe(x)
  expect(await p2).toBe(x)
  expect(await p3).toEqual({})
  expect(fn).toHaveBeenCalledTimes(2)
})

test("concurrency: 'latest' aborts the call in flight (no callbacks for it) and runs the new one", async () => {
  const onError = vi.fn()
  const onSuccess = vi.fn()
  const a = action(async (n: number, { signal }) => (n === 1 ? abortable(signal) : n), { concurrency: 'latest', onError, onSuccess })
  const p1 = a.run(1)
  const p2 = a.run(2)
  expect(await p1).toBeUndefined()
  expect(await p2).toBe(2)
  expect(onError).not.toHaveBeenCalled()
  expect(onSuccess).toHaveBeenCalledTimes(1)
  expect(a).toMatchObject({ pending: false, result: 2, error: undefined })
})

test('abort(): back to idle, no error, no callbacks; runAsync() of the cancelled call rejects with the AbortError', async () => {
  const onSettled = vi.fn()
  const a = action((_: void, { signal }) => abortable(signal), { onSettled })
  const p = a.runAsync()
  a.abort()
  await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  expect(a).toMatchObject({ pending: false, error: undefined })
  expect(onSettled).not.toHaveBeenCalled()
})

test('timeout fails the call with a TimeoutError: an error, so onError sees it', async () => {
  const onError = vi.fn()
  const a = action((_: void, { signal }) => abortable(signal), { timeout: 20, onError })
  await a.run()
  expect(a.error).toMatchObject({ name: 'TimeoutError' })
  expect(onError).toHaveBeenCalledWith(expect.objectContaining({ name: 'TimeoutError' }), undefined)
})

test('callbacks get the input too; configure() handlers run after, with meta; false skips them', async () => {
  const seen: unknown[] = []
  configure({ onSuccess: (v, { meta }) => seen.push(['global', v, meta]), onError: () => seen.push('global err') })
  const save = action(async (name: string) => `saved ${name}`, { meta: { success: 'Saved' }, onSuccess: (v, input) => seen.push(['own', v, input]) })
  const quiet = action(async () => { throw new Error('x') }, { onError: () => false })
  await save.run('Ada')
  await quiet.run()
  expect(seen).toEqual([['own', 'saved Ada', 'Ada'], ['global', 'saved Ada', { success: 'Saved' }]])
})

test('created in an island scope, the call in flight is aborted when the island goes away', async () => {
  let signal!: AbortSignal
  let a!: Action<void, never>
  const dispose = scope(() => { a = action((_: void, ctx) => { signal = ctx.signal; return abortable(ctx.signal) }) })
  const p = a.run()
  dispose()
  expect(signal.aborted).toBe(true)
  expect(await p).toBeUndefined()
  await flush()
})

test('#434 review: a call made from a pending subscriber joins the call that announced it (one fn run)', async () => {
  const { effect } = await import('../../src/runtime/index.ts')
  const fn = vi.fn(() => new Promise((done) => setTimeout(done, 5)))
  const a = action(fn)
  effect(() => { if (a.pending) void a.run() })
  await a.run()
  expect(fn).toHaveBeenCalledTimes(1)
})

test('review: a call whose function disposes its island at once is cancelled: no pending, no result, no callbacks', async () => {
  const onSuccess = vi.fn()
  let a!: Action<void, number>
  let signal!: AbortSignal
  const dispose = scope(() => { a = action((_: void, ctx) => { signal = ctx.signal; dispose(); return 1 }, { onSuccess }) })
  expect(await a.run()).toBeUndefined()
  expect(signal.aborted).toBe(true)
  expect(a).toMatchObject({ pending: false, result: undefined })
  expect(onSuccess).not.toHaveBeenCalled()
  // runAsync(): the cancel wins over the function's synchronous answer
  let b!: Action<void, number>
  const off = scope(() => { b = action((_: void, ctx) => { signal = ctx.signal; off(); return 1 }) })
  await expect(b.runAsync()).rejects.toBe(signal.reason)
})

test('review: a subscriber that throws when a call resets error leaves no half-made call: the same call again runs', async () => {
  const fn = vi.fn(async (n: number) => { if (fn.mock.calls.length === 1) throw new Error('nope'); return n })
  const a = action(fn)
  await a.run(1)
  let throws = true
  effect(() => { if (a.error === undefined && throws) { throws = false; throw new Error('subscriber') } })
  expect(() => a.run(1)).toThrow('subscriber')
  expect(await a.run(1)).toBe(1)
  expect(a).toMatchObject({ pending: false, error: undefined, result: 1 })
  expect(fn).toHaveBeenCalledTimes(2)
})

test('review: a call with an equal input made while the function starts joins it', async () => {
  const d = deferred<number>()
  let inner: Promise<number | undefined> | undefined
  const fn = vi.fn((_: number) => { inner ??= a.run(1); return d.promise })
  const a: Action<number, number> = action(fn)
  const p = a.run(1)
  d.resolve(7)
  expect(await p).toBe(7)
  expect(await inner).toBe(7)
  expect(fn).toHaveBeenCalledTimes(1)
})

test('review: calls whose inputs JSON writes alike (NaN and null, a Date and its string, two Maps) are not joined; equal BigInt inputs are', async () => {
  for (const [x, y, joined] of [
    [{ n: NaN }, { n: null }, false],
    [{ at: new Date(0) }, { at: new Date(0).toISOString() }, false],
    [new Map([['a', 1]]), new Map([['a', 2]]), false],
    [{ n: 5n }, { n: 5n }, true],
  ] as [unknown, unknown, boolean][]) {
    let calls = 0
    const a = action(async (v: unknown) => { calls++; await new Promise((f) => setTimeout(f, 5)); return v })
    const [r1, r2] = await Promise.all([a.runAsync(x), a.runAsync(y)])
    expect(r1).toBe(x)
    expect(calls, String(x)).toBe(joined ? 1 : 2)
    expect(r2).toBe(joined ? x : y)
  }
})

test('review: a call started by an abort listener during abort() runs, and owns pending', async () => {
  for (const cancel of ['abort', 'dispose'] as const) {
    const fn = vi.fn((n: number, { signal }: { signal: AbortSignal }) => {
      signal.addEventListener('abort', () => { if (n < 100) void a.run(n + 1) })
      return abortable(signal)
    })
    let a!: Action<number, never>
    const dispose = scope(() => { a = action(fn) })
    const p = a.run(1)
    if (cancel === 'abort') a.abort()
    else dispose()
    expect(fn.mock.calls.map((c) => c[0]), cancel).toEqual([1, 2])
    expect(a.pending, cancel).toBe(true)
    expect(await p).toBeUndefined()
    a.abort()
    expect(fn.mock.calls.map((c) => c[0]), cancel).toEqual([1, 2, 3])
  }
})

// #1105: an action names what it changes; those keys are invalidated after it succeeds, before onSuccess
test('#1105: invalidates, a list or a function of the input, runs after success and before onSuccess; not on failure', async () => {
  const log: string[] = []
  const posts = vi.fn(() => { log.push('posts refetch'); return Promise.resolve(log.length) })
  const user = vi.fn(() => Promise.resolve(1))
  resource(posts, { key: () => ['t1105-posts'] })
  resource(user, { key: () => ['t1105-user'] })
  await flush()
  log.length = 0
  const a = action((id: number) => (id < 0 ? Promise.reject(new Error('no')) : Promise.resolve(id)), {
    invalidates: (id) => [['t1105-posts'], ['t1105-post', id]],
    onSuccess: () => { log.push('onSuccess') },
  })
  await a.runAsync(7)
  expect(log).toEqual(['posts refetch', 'onSuccess'])
  expect(user).toHaveBeenCalledTimes(1)
  await action(() => Promise.resolve(1), { invalidates: [['t1105-user']] }).runAsync()
  await flush()
  expect(user).toHaveBeenCalledTimes(2)
  log.length = 0
  await a.run(-1)
  await flush()
  expect(log).toEqual([])
})

test('#1105 review: an invalidates that throws is reported; the call still succeeds and ends', async () => {
  const boom = new Error('bad keys')
  const reportError = vi.fn()
  vi.stubGlobal('reportError', reportError)
  const onSuccess = vi.fn()
  const a = action((n: number) => Promise.resolve(n), { invalidates: () => { throw boom }, onSuccess })
  await expect(a.runAsync(1)).resolves.toBe(1)
  expect(reportError).toHaveBeenCalledWith(boom)
  expect(a).toMatchObject({ pending: false, result: 1, error: undefined })
  expect(onSuccess).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()
})

test("#838: concurrency 'queue' runs calls one after another, in call order, equal inputs too; a cancel empties the queue", async () => {
  const started: number[] = []
  const gates = new Map<number, ReturnType<typeof deferred<number>>>()
  const save = action((n: number) => { started.push(n); const d = deferred<number>(); gates.set(n, d); return d.promise }, { concurrency: 'queue' })
  const a = save.runAsync(1)
  const b = save.runAsync(2)
  const c = save.run(2)
  await flush()
  expect(started).toEqual([1]) // the next waits for the one before it
  expect(save.pending).toBe(true)
  gates.get(1)!.reject(new Error('no'))
  await expect(a).rejects.toThrow('no')
  await flush()
  expect(started).toEqual([1, 2]) // a failure doesn't stop the queue
  gates.get(2)!.resolve(20)
  expect(await b).toBe(20)
  await flush()
  expect(started).toEqual([1, 2, 2]) // an equal input is queued, not joined
  save.abort()
  expect(await c).toBeUndefined()
  expect(save.pending).toBe(false)
  // cancelled before their turn (each waits for the one before it, if only a tick): never start
  const d1 = save.run(3)
  const d2 = save.run(4)
  save.abort()
  expect(await d1).toBeUndefined()
  expect(await d2).toBeUndefined()
  await flush()
  expect(started).toEqual([1, 2, 2])
  // the queue goes on after a cancel
  const e = save.runAsync(5)
  await flush()
  gates.get(5)!.resolve(50)
  expect(await e).toBe(50)
})

test("review: 'queue' keeps its place for a call made from the optimistic edit's subscribers, and a queued call clears the last error when it starts", async () => {
  const { resource } = await import('../../src/fetch/index.ts')
  const running: number[] = []
  let overlap = false
  const gates: ReturnType<typeof deferred<void>>[] = []
  const save = action(async (n: number) => {
    if (running.length) overlap = true
    running.push(n)
    const d = deferred<void>(); gates.push(d)
    try { await d.promise } finally { running.splice(running.indexOf(n), 1) }
    if (n < 0) throw new Error('bad')
    return n
  }, { concurrency: 'queue', optimistic: { key: ['q-reentry'], update: (_c: unknown, n: number) => n } })
  let again = true
  scope(() => {
    const r = resource(() => new Promise<never>(() => {}), { key: () => ['q-reentry'] })
    effect(() => { if (r.value === 1 && again) { again = false; void save.run(2) } })
  })
  const first = save.run(1)
  await flush()
  expect(running).toEqual([1])
  gates[0]!.resolve()
  await first
  await flush()
  expect(running).toEqual([2])
  expect(overlap).toBe(false)
  gates[1]!.resolve()
  await flush()
  // A fails, B queued behind it: B's start clears A's error
  const a = save.run(-1)
  const b = save.run(3)
  await flush()
  gates[2]!.resolve()
  await a
  await flush()
  expect(save.error).toBeUndefined()
  gates[3]!.resolve()
  expect(await b).toBe(3)
  expect(save.error).toBeUndefined()
})

test('#1951: two calls with different inputs: result is the newest call\'s answer, even when the older one ends last', async () => {
  const slow = deferred<string>(), fast = deferred<string>()
  const a = action((id: number) => (id === 1 ? slow.promise : fast.promise))
  const one = a.run(1), two = a.run(2)
  fast.resolve('two')
  await two
  expect(a.result).toBe('two')
  slow.resolve('one')
  await one
  expect(a.result).toBe('two') // the older call's later answer is dropped
  expect(a.pending).toBe(false)
})

test('#1951 review: an older call\'s error is cleared by a newer success; a newer call whose optimistic update throws keeps its error', async () => {
  const old = deferred<string>(), fresh = deferred<string>()
  const a = action((id: number) => (id === 1 ? old.promise : fresh.promise))
  const one = a.run(1), two = a.run(2)
  old.reject(new Error('old'))
  await one
  fresh.resolve('two')
  await two
  expect([a.result, a.error]).toEqual(['two', undefined])
  // a newer call fails in its optimistic update, before its request: an older call ending later doesn't replace that error
  const slow = deferred<string>()
  const b = action((n: number) => (n === 1 ? slow.promise : Promise.resolve('x')), { optimistic: { key: ['k'], update: (_v, n) => { if (n === 2) throw new Error('new'); return n } } })
  const first = b.run(1)
  await b.run(2)
  slow.reject(new Error('old'))
  await first
  expect((b.error as Error).message).toBe('new')
})
