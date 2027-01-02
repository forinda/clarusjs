// clarusjs/fetch: data an island fetches itself, in the browser. resource() runs a fetcher in an effect, so a fetcher
// that reads a signal (another resource's value, a state) runs again when it changes: requests chain through signals.
// The latest run wins (older runs are aborted and ignored), a disposed island aborts its run, and nothing is fetched
// on the server. batch() turns keys asked of one endpoint at the same moment into one request.
// @see https://clarusjs.com/guide/fetching
import { batch as group, effect, onDispose, state, untrack } from '../runtime/index.ts'
import { browser } from '../runtime/env.ts'
// Vite's flag: false in a browser build, which drops the server-only code under it (#838); true elsewhere (Node, tests)
const SSR = (import.meta as { env?: { SSR?: boolean } }).env?.SSR !== false
import { fillRoute, sitePrefix } from '../runtime/route-path.ts'

/**
 * An island's fetched data. Its getters read signals, so a template that shows them updates on its own.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#resource
 */
export type Resource<T> = {
  /** The last successful answer (kept during a refetch and after an error), or `initial`. */
  readonly value: T | undefined
  /** A run is in flight. */
  readonly loading: boolean
  /** The last run's error, cleared when a run starts. */
  readonly error: unknown
  /** Run now, aborting a run in flight. */
  refetch(): Promise<void>
  /** Cancel the run in flight: back to idle, the value kept, no error and no callbacks (a cancel isn't a failure). */
  abort(): void
  /** Set the shown value (e.g. optimistically, before a POST); the next run overwrites it, not one already in flight (the newest write wins). Keyed: its cache entry. */
  mutate(value: T): void
  /** The first answer (`value`), or the first run's error. On the server, `initial`. In handlers, not top level. */
  ready(): Promise<T | undefined>
}

/**
 * `resource()`'s options: a starting value, retry, refetch, and (with `key`) caching.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#resource
 */
export type ResourceOptions<T> = {
  /** The starting value (from the page's load()): shown in server HTML and while the browser revalidates. */
  initial?: T
  /**
   * Attempts after a failed one: a count, or a count with the delay before each (default 500 ms, doubling, ≤ 8 s) and
   * `when` an error is worth another attempt (default: not a 4xx answer but 408 and 429, nor an abort).
   */
  retry?: number | { count: number; delay?(attempt: number): number; when?(error: unknown, attempt: number): boolean }
  /**
   * When to run again: every `interval` ms while the page is visible; on `focus` (the page shown again); on `online`
   * (the connection back, so a resource that failed offline recovers; default true, false with `onStart: false`).
   * `onStart` (default true): run on attach. With `onStart: false` the resource doesn't follow its signals until a
   * first run.
   */
  refetch?: { interval?: number; focus?: boolean; online?: boolean; onStart?: boolean }
  /** Cache answers by this key (`['items', { page }]`), page-wide: seen keys need no request until invalidated. */
  key?: () => CacheKey | undefined | null | false
  /** With `key`: refetch cached answers older than this (ms). Unset: fresh until invalidated. */
  stale?: number
  /** With `key`: keep an unshown answer this long (ms, default 5 min). */
  keep?: number
  /** Fail a run (retries included) after this many ms, with a `TimeoutError`: an error, unlike `abort()`. */
  timeout?: number
} & Callbacks<T>

/**
 * What happens after a request settles, once per request (an event, so the same error twice is two calls; an effect
 * on `error` is for state). A cancel calls none of them; with `retry`, after the last attempt. Browser only.
 * @stability stable
 * @see https://clarusjs.com/guide/fetching#errors
 */
export type Callbacks<T, I = void> = {
  /** It succeeded (an action's input second). Return `false` to skip `configure()`'s `onSuccess`. */
  onSuccess?(value: T, input: I): unknown
  /** It failed (a timeout too). Return `false` to skip `configure()`'s `onError` (handled here). */
  onError?(error: unknown, input: I): unknown
  /** After either, last: `(value, undefined)` or `(undefined, error)`. */
  onSettled?(value: T | undefined, error: unknown, input: I): unknown
  /** Anything for `configure()`'s handlers: `{ success: 'Saved' }`, `{ silent: true }`. */
  meta?: Record<string, unknown>
}

/**
 * Handlers for every resource and action on the page, after their own callbacks: toasts in one place.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#configure
 */
export type Handlers = {
  onSuccess?(value: unknown, ctx: { meta: Record<string, unknown> | undefined }): void
  onError?(error: unknown, ctx: { meta: Record<string, unknown> | undefined }): void
}
let handlers: Handlers = {}

/**
 * Set the handlers every resource and action calls after its own callbacks (one place for toasts); replaces the
 * previous ones. An instance's `meta` reaches them; its own callback returning `false` skips them.
 * @example
 * ```ts
 * configure({
 *   onError: (e, { meta }) => { if (!meta?.silent) toast.error(String(e)) },
 *   onSuccess: (_, { meta }) => { if (meta?.success) toast(String(meta.success)) },
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#configure
 */
export function configure(next: Handlers): void {
  handlers = next
}

/** A callback that throws is reported (like an uncaught error), and changes nothing. */
const call = (fn: ((...a: any[]) => unknown) | undefined, ...args: unknown[]): unknown => {
  // Browsers: reportError (a window 'error' event, as uncaught; error trackers see it). Elsewhere: the console.
  try { return fn?.(...args) } catch (err) { (globalThis.reportError ?? console.error)(err) }
}
/** A settled request: the instance's callbacks, then the global handlers unless the instance said `false`. */
const settled = <T, I>(o: Callbacks<T, I>, ok: boolean, value: unknown, err?: unknown, input?: I): void => {
  const ctx = { meta: o.meta }
  if (ok) { if (call(o.onSuccess, value, input) !== false) call(handlers.onSuccess, value, ctx) }
  else if (call(o.onError, err, input) !== false) call(handlers.onError, err, ctx)
  call(o.onSettled, ok ? value : undefined, ok ? undefined : err, input)
}

/** `signal`, also aborted after `ms` with a `TimeoutError`. */
const within = (signal: AbortSignal, ms: number | undefined) => (ms === undefined ? signal : AbortSignal.any([signal, AbortSignal.timeout(ms)]))

/**
 * A fetcher's answer: a value, a promise of one, or undefined/null/false for "not ready" (a chain still waiting). An
 * async fetcher resolving to undefined is "not ready" too. Signals it reads before its first `await` are tracked.
 */
type Fetcher<T> = (ctx: { signal: AbortSignal }) => T | Promise<T> | undefined | null | false

/**
 * Runs `fetcher` in the browser and gives its answer as `value`, `loading` and `error`, which update an island's
 * template on their own. It runs again when a signal the fetcher reads changes (another resource's `value`, a
 * `state`), so requests chain; a falsy return means "not ready" (no request). The latest run wins; an island that
 * goes away aborts its run. On the server the fetcher never runs.
 *
 * @param fetcher Returns the value or a promise of it (it can be `async`); pass `signal` on to `fetch`. Signals it
 *   reads before its first `await` are the ones it follows.
 * @param options `initial` (a starting value), `retry`, `refetch: { interval, focus, online, onStart }`.
 * @returns A {@link Resource}: `value`, `loading`, `error`, `refetch()`, `mutate()`.
 * @example
 * ```ts
 * const team = resource(({ signal }) => json('/api/team', { signal }))
 * // A chain: waits for the team, and runs again when it changes.
 * const members = resource(({ signal }) => team.value && json(`/api/teams/${team.value.id}/members`, { signal }), {
 *   retry: 2,
 *   refetch: { interval: 30_000 },
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#resource
 */
export function resource<T>(fetcher: Fetcher<T>, options: ResourceOptions<T> = {}): Resource<T> {
  // Made while HTML is rendered (an island rendering a child, render() in clarusjs/testing: #2185), it is the server's
  // copy: it shows its loading state and fetches nothing; the island's own, once attached, does
  const live = browser && !(globalThis as { __clRender?: number }).__clRender
  const value = state<T | undefined>(options.initial)
  const loading = state(!live && options.initial === undefined)
  // #838: on the server, a key the render seeded (seed() in load(), a loader or <script server>) renders the seed, as
  // the browser starts from it. Looked up from the request answered now on each read, never kept: a resource made
  // during one request (a module first imported then) lives on, and must not show that request's seed to the next.
  const seeded = (): { v: T } | undefined => !SSR || browser || options.initial !== undefined ? undefined : (globalThis as { __clScope?: { seeded?(key: unknown, hash: (k: unknown) => string): { v: T } | undefined } }).__clScope?.seeded?.(options.key, hash)
  const error = state<unknown>(undefined)
  const tick = state(0) // refetch(): makes the effect run again, so the fetcher's signals are tracked anew
  let controller: AbortController | undefined
  let runs = 0
  let wrote = 0 // the run a mutate() came during: its answer is older than that write (#1921), as a keyed one is
  let pending: Promise<void> = Promise.resolve()
  let stop: (() => void) | undefined
  let disposed = false
  let quiet = options.initial !== undefined // revalidating initial: no loading state for the first run
  let busy = false // a run is in flight (quietly too): interval, focus and online skip
  let inFetcher = false // the fetcher is running: reading this resource there mustn't subscribe it to itself
  const retry = typeof options.retry === 'number' ? { count: options.retry } : options.retry ?? { count: 0 }
  const delay = retry.delay ?? ((attempt: number) => Math.min(500 * 2 ** (attempt - 1), 8000))
  // A 4xx won't change by asking again (408 and 429 may), nor will an abort (#1103)
  const when = retry.when ?? ((e: any) => !/^(4(?!08|29)\d\d|AbortError)$/.test(e?.status ?? e?.name))

  const keyed = live && !!options.key
  let entry: Entry | undefined // the cache entry this (keyed) resource shows
  let force = 0 // 1, refetch(): a request of its own; 2, interval, focus or online: past a fresh answer, sharing one in flight
  let cancelled = -1 // the entry request (its seq) an abort() left in flight: its answer isn't shown here
  const user: User = {
    keep: options.keep ?? KEEP,
    // Answers reach a keyed resource only through its entry; not the one a cancelled run left in flight (abort()).
    push: (v, seq) => { if (!disposed && seq !== cancelled) value.set(v as T) },
    rerun: () => { if (stop) tick.set(untrack(tick.get) + 1) }, // invalidated: run again (a miss), not forced
  }
  const join = (e?: Entry) => {
    if (e === entry) return
    if (entry) { entry.users.delete(user); release(entry, user) }
    entry = e
    if (e) { e.users.add(user); clearTimeout(e.drop) }
  }
  if (keyed && options.initial !== undefined) {
    try {
      const k = untrack(options.key!)
      // What the HTML shows now beats an older cached answer: fresh, no request. The same answer again (another
      // resource from this page load) changes nothing: a request already on its way stays the newest.
      if (k) { const e = entryOf(k); if (!e.has || !same(e.value, options.initial)) store(e, options.initial, ++e.seq) }
    } catch {} // a key that throws is an error on the first run
  }

  const run = () => {
    tick.get()
    cancelled = -1 // a new run shows what it gets, even from the request a cancelled one left
    const forced = force
    force = 0
    controller?.abort()
    const id = ++runs
    const c = (controller = new AbortController())
    const signal = within(c.signal, options.timeout)
    let state: 'not ready' | 'hit' | 'fetch' = 'fetch'
    let out: unknown // the fetcher's answer (unkeyed), the entry's request (keyed), or a cached value (a hit)
    inFetcher = true
    try {
      if (keyed) {
        const k = options.key!()
        if (!k) state = 'not ready'
        else {
          const e = entryOf(k)
          join(e)
          if (!forced && e.has && !e.invalid && (options.stale === undefined || Date.now() - e.at < options.stale)) {
            state = 'hit'
            out = e.value
          } else if (forced != 1 && e.pending) out = e.pending // the same key asked at the same time: one request
          else {
            // The entry's own signal: the request goes on while a resource or a prefetch waits for it (#868 C4).
            const rs = within((e.ac = new AbortController()).signal, options.timeout)
            const first = fetcher({ signal: rs }) // reads here are tracked
            if (first === undefined || first === null || first === false) state = 'not ready'
            else out = track(e, retrying(first, () => fetcher({ signal: rs }), rs))
          }
        }
        if (state === 'not ready') join(undefined)
      } else {
        out = fetcher({ signal }) // reads here are tracked
        if (out === undefined || out === null || out === false) state = 'not ready'
      }
    } catch (err) { out = Promise.reject(err); state = 'fetch' } finally { inFetcher = false }
    pending = untrack(() => {
      const wasQuiet = quiet
      quiet = false
      if (state !== 'fetch') {
        controller = undefined
        busy = false
        if (state === 'hit') { value.set(out as T); error.set(undefined) }
        loading.set(false) // not ready: keep the last value
        return Promise.resolve()
      }
      error.set(undefined)
      if (!wasQuiet) loading.set(true)
      busy = true
      const latest = () => id === runs && !disposed
      // Keyed answers arrive through the entry (store → push), only if still its newest.
      // Keyed: the entry's request may be shared, so this run waits for it or for its own signal (a timeout), whichever
      // comes first; the request itself goes on for the other resources and the cache.
      return (keyed ? Promise.race([out as Promise<T>, aborted(signal)]) : retrying(out, () => fetcher({ signal }), signal)).then(
        // An async "not ready" resolves to undefined: keep the value.
        (v) => { if (latest()) { if (!keyed && v !== undefined && wrote !== id) value.set(v); loading.set(false); busy = false; if (v !== undefined) settled(options, true, v) } },
        // Aborted (a timeout here): its reason, whatever the client threw for it (axios: CanceledError).
        (e) => { if (latest()) { const err = signal.aborted ? signal.reason : e; error.set(err); loading.set(false); busy = false; settled(options, false, undefined, err) } },
      )
    })
  }

  function retrying(first: unknown, again: () => unknown, signal: AbortSignal): Promise<T> {
    const attempt = async (n: number): Promise<T> => {
      try { return await (n === 0 ? first : again()) as T } catch (err) {
        if (n >= retry.count || signal.aborted || !when(err, n + 1)) throw err
        await sleep(delay(n + 1), signal)
        return attempt(n + 1)
      }
    }
    return attempt(0)
  }

  const timers: (() => void)[] = []
  const dispose = () => { disposed = true; stop?.(); controller?.abort(); for (const t of timers) t(); join(undefined) }
  // Interval, focus and online refetches don't interrupt a run in flight (it's already fresh); only refetch() does.
  // `online` runs on hidden pages too: nothing else would bring a background tab's failed resource back.
  const again = (e?: Event) => { if (!busy && (e?.type == 'online' || document.visibilityState !== 'hidden')) void refetch(2) }
  if (live) {
    onDispose(dispose)
    // online: on by default (#923·7), but a resource that waits for a first run (onStart: false) isn't started by it
    const { interval, focus, onStart = true, online = onStart } = options.refetch ?? {}
    if (onStart) stop = effect(run)
    if (interval) { const t = setInterval(again, interval); timers.push(() => clearInterval(t)) }
    if (focus) { document.addEventListener('visibilitychange', again); timers.push(() => document.removeEventListener('visibilitychange', again)) }
    if (online) { addEventListener('online', again); timers.push(() => removeEventListener('online', again)) }
  }

  // Read inside its own fetcher (a guard on loading, a cursor from value): untracked, or its own writes would rerun it.
  const read = <V>(s: { get(): V }) => (inFetcher ? untrack(s.get) : s.get())
  const refetch = (f: number) => {
    if (!live || disposed) return Promise.resolve()
    force = f
    if (stop) tick.set(untrack(tick.get) + 1)
    else stop = effect(run) // the first run of a resource that didn't start on attach
    // Inside a signals batch() the run starts when the batch ends: wait for that, then for the run.
    return Promise.resolve().then(() => pending)
  }
  return {
    get value() { const s = SSR ? seeded() : undefined; return s ? s.v : read(value) },
    get loading() { return read(loading) && !(SSR && seeded()) },
    get error() { return read(error) },
    refetch: () => refetch(1),
    abort() {
      if (!controller) return
      runs++ // its answer, or its abort, is no longer this resource's
      if (entry?.pending) cancelled = entry.seq // keyed: the request goes on for others; its answer isn't shown here
      controller.abort()
      controller = undefined
      busy = false
      loading.set(false)
    },
    // Server: unchanged. Keyed: writes the entry.
    mutate(v) { if (live) { if (entry) store(entry, v, ++entry.seq); else { wrote = runs; value.set(v) } } },
    async ready() {
      for (let p; p !== pending; ) { p = pending; await p } // until no newer run started meanwhile
      const s = SSR ? seeded() : undefined
      const v = s ? s.v : untrack(value.get)
      if (v === undefined && untrack(error.get) !== undefined) throw untrack(error.get)
      return v
    },
  }
}

/**
 * A one-off async call (delete, save, like): what `action()` gives. Its getters read signals.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#action
 */
export type Action<I, R> = {
  /** A call is in flight (any of them). */
  readonly pending: boolean
  /** The last call's error (a timeout too, not a cancel), cleared when a call starts. */
  readonly error: unknown
  /** The last successful call's answer, kept until the next success. */
  readonly result: R | undefined
  /** Call it: resolves to the answer, or `undefined` if it failed or was cancelled. Never rejects. */
  run(input: I): Promise<R | undefined>
  /** Call it, and reject if it fails or is cancelled (for try/catch and chains). */
  runAsync(input: I): Promise<R>
  /** Cancel the calls in flight: back to idle, no error, no callbacks. */
  abort(): void
}

/**
 * `action()`'s options: `timeout`, `concurrency`, and the callbacks and `meta` a resource takes.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#action
 */
export type ActionOptions<I, R> = {
  /** Fail a call after this many ms, with a `TimeoutError`. */
  timeout?: number
  /** A call while one runs: `'join'` (default) shares the one in flight with an equal input (no double submit), and runs
   * one with another input alongside it; `'latest'` cancels the calls in flight; `'queue'` runs each call after the ones
   * before it have settled, in call order (saves that must reach the server in order). */
  concurrency?: 'join' | 'latest' | 'queue'
  /** The cache keys the call changes (`[['posts'], ['post', id]]`, or a function of its input): invalidated when it
   * succeeds, before `onSuccess`, as `invalidate()` of each. */
  invalidates?: KeyPrefix[] | ((input: I) => KeyPrefix[])
  /**
   * An optimistic edit (#1106): `update` changes the cached entry at `key` at once. Once the last edit of the key
   * settles, the key is fetched again (the server's answer wins); when every edit since its last confirmed value
   * failed, that value comes back instead, with no request. A failure never undoes another edit still in flight.
   */
  optimistic?: { key: CacheKey | ((input: I) => CacheKey); update: (current: any, input: I) => unknown }
} & Callbacks<R, I>

/** Rejects with the signal's reason when it aborts: a call ends on cancel or timeout even if it ignores `signal`. */
const aborted = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

/**
 * A one-off async call from the browser (delete, save, like), with `pending`, `error` and `result` for the template.
 * `run()` never rejects (the error lands in `error`, `onError` and `configure()`'s handler); `runAsync()` does. A
 * call with an equal input while one runs joins it; another input runs alongside it. Created in an island, the calls
 * in flight are cancelled when the island goes away. On the server nothing runs.
 *
 * @param fn Gets the input and `{ signal }` (pass it on to `request()`); returns the answer or a promise of it.
 * @param options `timeout`, `concurrency` (`'join'`, `'latest'` or `'queue'`), `onSuccess` / `onError` / `onSettled`, `meta`.
 * @example
 * ```ts
 * const remove = action((id: number, { signal }) => request(`/api/posts/${id}`, { method: 'DELETE', signal }), {
 *   meta: { success: 'Deleted' },
 *   onSuccess: () => invalidate(['posts']),
 * })
 * // <button (click)="remove.run(post.id)" [disabled]="remove.pending">Delete</button>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#action
 */
export function action<I = void, R = unknown>(fn: (input: I, ctx: { signal: AbortSignal }) => R | Promise<R>, options: ActionOptions<I, R> = {}): Action<I, R> {
  const pending = state(false)
  const error = state<unknown>(undefined)
  const result = state<R | undefined>(undefined)
  // The calls in flight, by their input's hash: an equal input joins one; another input runs alongside it.
  const calls = new Map<unknown, { p?: Promise<R>; c: AbortController }>()
  // The calls in flight now: one an abort listener starts runs (and keeps pending), not cancelled in turn forever.
  const abort = () => { const all = [...calls.values()]; calls.clear(); for (const { c } of all) c.abort(); pending.set(calls.size > 0) }
  if (browser) onDispose(abort)
  let tail: Promise<unknown> = Promise.resolve() // with 'queue': the last call, settled or not
  // #1951: calls by when they started, and the newest one result or error shows: an older call that ends later is dropped
  let started = 0, shown = 0
  const runAsync = (input: I): Promise<R> => {
    if (!browser) return Promise.resolve(undefined as R)
    let h: unknown = input
    try { h = hash(input, 1) } catch {} // by value, as data (NaN isn't null, nor a Date its string); a cycle joins only the same object
    let prev: Promise<unknown> | undefined
    let turn = () => {}
    // After the call before it; each call its own, never joined. Its place is taken now, before an optimistic edit's
    // subscribers run: a call one of them makes waits for this one.
    if (options.concurrency === 'queue') prev = tail, tail = new Promise<void>((r) => (turn = r)), h = {}
    if (options.concurrency === 'latest') abort()
    else if (calls.has(h)) { const r = calls.get(h)!; return r.p ?? Promise.resolve().then(() => r.p!) } // joined while fn starts: p is set by then
    const c = new AbortController()
    const signal = within(c.signal, options.timeout)
    const rec: { p?: Promise<R>; c: AbortController } = { c }
    // Its place among calls, taken before an optimistic edit's subscribers run (one may start a call: that one is newer)
    const id = ++started
    const newest = () => id > shown && (shown = id) > 0
    // #1106: the edit shows now; `done` settles it. The entry keeps its last confirmed value (b) while edits are in
    // flight (o), and whether one of them worked (k).
    const opt = options.optimistic
    let done = (_ok: boolean) => {}
    if (opt) {
      // #1920: a key() or update() that throws fails the call (error, onError; run() resolves undefined) before the
      // key's count of edits is raised, and the next queued call isn't held
      let key: unknown[], e: Entry, next: unknown
      try {
        key = typeof opt.key == 'function' ? opt.key(input) : opt.key
        e = entryOf(key)
        next = opt.update(e.value, input)
      } catch (x) {
        turn()
        group(() => newest() && error.set(x))
        settled(options, false, undefined, x, input)
        return Promise.reject(x)
      }
      if (!e.o) { e.b = e.has ? [e.value] : undefined; e.k = false }
      e.o = (e.o ?? 0) + 1
      store(e, next, ++e.seq)
      release(e)
      done = (ok) => { e.k ||= ok; if (--e.o!) return; e.k || !e.b ? invalidate(key) : store(e, e.b[0], ++e.seq) }
    }
    // Registered before fn and subscribers run: an abort() from them (its island going away) finds and cancels it.
    calls.set(h, rec)
    const mine = () => calls.get(h) === rec // not cancelled, nor replaced
    const end = (set: () => void) => { calls.delete(h); group(() => { set(); pending.set(calls.size > 0) }) }
    // The abort listener first: a function that cancels its own call (disposing its island) loses to the cancel.
    const p = (rec.p = Promise.race([aborted(signal), (async () => {
      if (prev) await prev, signal.throwIfAborted(), error.set(undefined) // its turn (cancelled meanwhile: never starts), a fresh error
      return fn(input, { signal })
    })()]).then(
      (v) => {
        // What it changed is stale even if a newer call replaced this one (#1105); a throw is reported, as a callback's
        const keys = options.invalidates
        call(() => { for (const k of (typeof keys == 'function' ? keys(input) : keys) ?? []) invalidate(k) })
        done(true)
        if (mine()) { end(() => newest() && (result.set(v), error.set(undefined))); settled(options, true, v, undefined, input) }
        return v
      },
      (e) => {
        const err = signal.aborted ? signal.reason : e // a timeout or cancel, whatever the client threw (axios: CanceledError)
        done(signal.aborted) // #1921: cancelled or timed out, it may have reached the server: the key is fetched again
        if (mine()) { end(() => newest() && error.set(err)); settled(options, false, undefined, err, input) }
        throw err
      },
    ))
    if (prev) p.then(turn, turn)
    // Subscribers run once the call is whole (p set): one that throws leaves a call the same input can join.
    group(() => { error.set(undefined); if (mine()) pending.set(true) }) // cancelled already: stays idle
    return p
  }
  return {
    get pending() { return pending.get() },
    get error() { return error.get() },
    get result() { return result.get() },
    run: (input) => runAsync(input).catch(() => undefined),
    runAsync,
    abort,
  }
}

// The keyed cache (#287): one entry per key, shared by every resource on the page. In the browser only.
type User = { keep: number; push(v: unknown, seq: number): void; rerun(): void }
type Entry = {
  key: unknown[]; value?: unknown; has: boolean; at: number; invalid: boolean
  seq: number // bumped by each request, invalidate(), setData() and mutate(): only the newest answer is stored
  pending?: Promise<unknown>; users: Set<User>; keep?: number; drop?: ReturnType<typeof setTimeout>
  ac?: AbortController // a resource's request: aborted when no resource waits for it
  o?: number; b?: [unknown]; k?: boolean // optimistic edits in flight, the value before them, whether one worked (#1106)
}
const KEEP = 5 * 60_000
const cache = new Map<string, Entry>()
/**
 * A key's hash: JSON with object keys sorted, so { page, q } and { q, page } are one key. Keys are plain values:
 * like JSON, undefined properties drop out, and Maps and Sets are all `{}`.
 */
// The same data: by its JSON with what JSON loses written out (the data the page sends, runtime/serialize.ts: Map,
// Set, BigInt, Date, undefined, NaN, ±Infinity, -0), or for what that can't write (a cycle), as the same value.
// An object with its own `$cl` key is written out too (as serialize.ts escapes it), so it never matches one.
const same = (a: unknown, b: unknown) => { try { return hash(a, 1) === hash(b, 1) } catch { return Object.is(a, b) } }
const hash = (v: unknown, data?: 1) => JSON.stringify(v, function (this: Record<string, unknown>, k, x) {
  const raw = this[k] // before toJSON: a Date, not its string
  if (data && (raw === undefined || raw instanceof Date || typeof raw === 'bigint' || (typeof raw === 'number' && (!Number.isFinite(raw) || Object.is(raw, -0))))) {
    return { $cl: [typeof raw, raw instanceof Date ? raw.getTime() : Object.is(raw, -0) ? '-0' : String(raw)] }
  }
  if (data && (x instanceof Map || x instanceof Set)) return { $cl: [x instanceof Map ? 'm' : 's', ...x] }
  if (!x || typeof x !== 'object' || Array.isArray(x)) return x
  const o = Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return data && '$cl' in x ? { $cl: ['o', o] } : Object.fromEntries(o) // entries: an array, not escaped again
})
// #838 P4: the page's cache seeds (runtime/loader.ts, from its data block): applied once per block, before the next
// look-up or invalidate() (so a later invalidation stands). A seed is stored when the key has no answer or one older
// than the block's arrival (`at`, the browser's clock: never compared with the server's), and is `at` old.
let seeded: unknown
const seeds = () => {
  const s = (globalThis as { __clSeeds?: { at: number; c: [unknown[], unknown][] } }).__clSeeds
  if (s && s != seeded) {
    seeded = s
    for (const [k, v] of s.c) {
      const e = entryOf(k)
      if (!e.has || e.at < s.at) store(e, v, ++e.seq), e.at = s.at, release(e)
    }
  }
}
const entryOf = (key: unknown[]): Entry => {
  seeds()
  const h = hash(key)
  let e = cache.get(h)
  if (!e) cache.set(h, (e = { key, has: false, at: 0, invalid: false, seq: 0, users: new Set() }))
  return e
}
/** Nothing (else) shows `e`: drop it after its users' keep (the one leaving, if it was the last) unless one comes back. */
const release = (e: Entry, leaving?: User) => {
  e.keep = e.users.size ? Math.max(...[...e.users].map((u) => u.keep)) : leaving?.keep ?? e.keep
  if (e.users.size) return
  // Detached before the abort (the argument is evaluated after `e.ac.abort` is looked up, abort(undefined) = abort()):
  // an abort listener asking for the key again starts its own request rather than joining this aborted one
  e.ac?.abort(e.pending = e.ac = undefined)
  clearTimeout(e.drop)
  e.drop = setTimeout(() => { if (!e.users.size) cache.delete(hash(e.key)) }, e.keep ?? KEEP)
}
// Structural sharing (#838·5): the parts of `b` equal to `a`'s are `a`'s own objects, and all of it equal is `a`, so a
// refetch or setData changes only the rows and holes whose data changed. Plain objects and arrays only: anything else
// (a Date, a Map, a class) is taken as given.
// Ordinary arrays and objects only: an Array subclass keeps its class
const plain = (v: unknown): v is Record<string, unknown> => !!v && [Array.prototype, Object.prototype].includes(Object.getPrototypeOf(v))
const share = (a: unknown, b: unknown): unknown => {
  if (Object.is(a, b)) return a
  if (!plain(a) || !plain(b) || Array.isArray(a) !== Array.isArray(b)) return b
  // Arrays: the same length too (Object.keys skips holes), and a copy as long as `b`, holes kept
  let kept = Object.keys(a).length === Object.keys(b).length && a.length === b.length
  let reused = false // some of `a` is in it (kept whole, or in part): else `b` itself, as given, is the answer
  const out: Record<string, unknown> = Array.isArray(b) ? Array(b.length) as never : {}
  // Own keys only, each written as data: a "__proto__" key (JSON.parse makes one) never becomes the copy's prototype
  for (const k of Object.keys(b)) {
    const own = Object.hasOwn(a, k)
    const v = share(own ? a[k] : undefined, b[k])
    Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true })
    kept &&= own && Object.is(v, a[k])
    reused ||= !Object.is(v, b[k])
  }
  return kept ? a : reused ? out : b
}
/** Store an answer if it's still the entry's newest (no later request, invalidate or setData), and show it. */
const store = (e: Entry, v: unknown, seq: number) => {
  if (seq !== e.seq) return
  // ponytail: a cycle in the answer overflows the stack and is taken as given; a seen-set when cycles are common
  if (e.has) try { v = share(e.value, v) } catch {}
  Object.assign(e, { value: v, has: true, at: Date.now(), invalid: false })
  for (const u of e.users) u.push(v, seq)
}
/** The entry's newest request: stores what it gets (if still newest). */
const track = <T>(e: Entry, answer: Promise<T>): Promise<T> => {
  const seq = ++e.seq
  const p = answer.then((v) => { if (v !== undefined) store(e, v, seq); return v })
  e.pending = p
  const clear = () => { if (e.pending === p) e.pending = undefined }
  p.then(clear, clear)
  return p
}

/**
 * Your app's cache keys, by name, with the arguments after it, declared by merging. Empty, keys are `unknown[]`.
 * @example
 * ```ts
 * declare module 'clarusjs/fetch' {
 *   interface Keys { items: [query: { page: number }]; posts: []; user: [id: string] }
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/fetching#typed-keys
 */
export interface Keys {}
// The keys a map declares: `[name, ...arguments]`, for each name.
/** @internal */
export type CacheKeyFrom<M> = { [K in keyof M & string]: M[K] extends unknown[] ? [K, ...M[K]] : never }[keyof M & string]
// Every start of a tuple, [] included, element by element, so optional and rest elements keep their shorter prefixes
// (#1669 review): [a: string, ...b: string[]] gives [] | [string] | [string, ...string[]].
type Starts<T extends unknown[]> = T extends [] ? []
  : T extends [infer H, ...infer R] ? [] | [H, ...Starts<R>]
  : number extends T['length'] ? T // a rest tail (and optionals before it) already takes any length
  : T extends [(infer H)?, ...infer R] ? [] | [H, ...Starts<R>]
  : T
// Any start of one of those keys, `[]` included, as invalidate() takes.
/** @internal */
export type KeyPrefixFrom<M> = Starts<CacheKeyFrom<M>>
/**
 * A cache key: one of `Keys`', else any array.
 * @stability stable
 * @see https://clarusjs.com/guide/fetching#typed-keys
 */
export type CacheKey = keyof Keys extends never ? unknown[] : CacheKeyFrom<Keys>
/**
 * The start of a cache key, as `invalidate()` takes.
 * @stability stable
 * @see https://clarusjs.com/guide/fetching#typed-keys
 */
export type KeyPrefix = keyof Keys extends never ? unknown[] : KeyPrefixFrom<Keys>

/**
 * Mark every cached answer whose key starts with `prefix` (element by element) as stale: the resources showing one
 * fetch it again now, the others when next used. With no prefix: everything.
 * @example
 * ```ts
 * await fetch(`/api/items/${id}`, { method: 'PATCH', body })
 * invalidate(['items']) // every cached page of items
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#invalidate
 */
export function invalidate(prefix: KeyPrefix = [] as KeyPrefix): void {
  if (!browser) return
  seeds()
  const parts = (prefix as unknown[]).map((p) => hash(p))
  group(() => {
    for (const e of cache.values()) {
      if (!parts.every((p, i) => i < e.key.length && hash(e.key[i]) === p)) continue
      e.seq++ // an answer already on its way is stale: its request detached, then aborted (#1748)
      e.pending = undefined // also with no controller (a prefetch's request): `?.` skips abort()'s argument then
      e.ac?.abort(e.pending = e.ac = undefined)
      e.invalid = true
      for (const u of e.users) u.rerun() // the first starts one request; the others share it
    }
  })
}

/**
 * Set a cached answer (an optimistic edit) and show it in every resource using that key; creates it if missing.
 * @example
 * ```ts
 * setData<Item[]>(['items', { page }], (rows = []) => rows.map((r) => (r.id === id ? { ...r, name } : r)))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#setdata
 */
export function setData<T>(key: CacheKey, value: T | ((prev: T | undefined) => T)): void {
  if (!browser) return
  const e = entryOf(key)
  store(e, typeof value === 'function' ? (value as (prev: T | undefined) => T)(e.value as T | undefined) : value, ++e.seq)
  release(e)
}

/**
 * Fetch an answer into the cache ahead of time (the next page), unless it's there and fresh. Errors are ignored.
 * @example
 * ```ts
 * prefetch(['items', { page: page + 1 }], ({ signal }) => json(`/api/items?page=${page + 1}`, { signal }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#prefetch
 */
export function prefetch<T>(key: CacheKey, fetcher: (ctx: { signal: AbortSignal }) => T | Promise<T>): Promise<void> {
  if (!browser) return Promise.resolve()
  const e = entryOf(key)
  // Joined, a resource's request goes on for it; answered from a fresh value, a refresh in flight stays abortable
  const p = e.has && !e.invalid ? Promise.resolve() : (e.ac = undefined, e.pending ?? track(e, (async () => fetcher({ signal: new AbortController().signal }))()))
  release(e)
  return p.then(() => {}, () => {})
}

/** Wait `ms`; rejects when `signal` aborts first. */
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(t); reject(signal.reason) }
    const t = setTimeout(() => { signal.removeEventListener('abort', abort); resolve() }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })

/**
 * Keys asked of one endpoint at the same moment, answered by one request: what `batch()` gives.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#batch
 */
export type Batch<T> = { get(key: string): Promise<T> }

/**
 * One request for the keys asked at the same moment (the same task, or within `wait` ms), from the islands asking
 * then (islands attaching later, such as on idle or when visible, join with a longer `wait`):
 * `load(keys)` answers each key. Concurrent asks for a key share its request; nothing is kept after it settles.
 * `max` splits a large batch. Share it from a module (`export const stats = batch(…)`).
 *
 * @param load Fetches the answers for `keys`: an object with one entry per key.
 * @param options `wait` (ms to collect keys), `max` (keys per request).
 * @returns `{ get(key) }`: a promise of that key's answer.
 * @example
 * ```ts
 * // stores/stats.ts: every card on the page joins the same request
 * export const stats = batch((keys, { signal }) => json(`/api/stats?keys=${keys.join(',')}`, { signal }))
 * // in a card's script
 * const visits = resource(() => stats.get('visits'))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#batch
 */
export function batch<T>(
  load: (keys: string[], ctx: { signal: AbortSignal }) => Record<string, T> | Promise<Record<string, T>>,
  options: { wait?: number; max?: number } = {},
): Batch<T> {
  type Waiting = { resolve(v: T): void; reject(e: unknown): void }
  let queued: Map<string, Waiting> | undefined
  const inFlight = new Map<string, Promise<T>>()
  const send = (keys: Map<string, Waiting>) => {
    // ponytail: a batch request isn't aborted when its callers go (others may wait on it); it runs to the end.
    const settle = (fn: (key: string, w: Waiting) => void) => { for (const [key, w] of keys) { inFlight.delete(key); fn(key, w) } }
    Promise.resolve()
      .then(() => load([...keys.keys()], { signal: new AbortController().signal }))
      .then(
        // Only the answer's own keys count; an answer that isn't an object (null, a forgotten return) answers none.
        (answers) => settle((key, w) => (answers !== null && typeof answers === 'object' && Object.hasOwn(answers, key) ? w.resolve(answers[key]!) : w.reject(new Error(`batch: no answer for "${key}"`)))),
        (err) => settle((_, w) => w.reject(err)),
      )
  }
  const flush = () => {
    const all = [...queued!]
    queued = undefined
    const max = Math.max(1, options.max ?? all.length)
    for (let i = 0; i < all.length; i += max) send(new Map(all.slice(i, i + max)))
  }
  return {
    get(key) {
      const pending = inFlight.get(key)
      if (pending) return pending
      if (!queued) {
        queued = new Map()
        // Until the current task ends by default: islands attach one after another (each after its own import),
        // in different microtasks of one task.
        setTimeout(flush, options.wait ?? 0)
      }
      let w!: Waiting
      const promise = new Promise<T>((resolve, reject) => { w = { resolve, reject } })
      queued.set(key, w)
      inFlight.set(key, promise)
      return promise
    },
  }
}

/**
 * What `request()` reads from a response: by default from its `Content-Type` (JSON for `application/json` and
 * `+json` types, text for `text/*` and XML, else a Blob; nothing for a 204), or as `as` says.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#request
 */
export type ReadAs = 'json' | 'text' | 'blob' | 'arrayBuffer' | 'formData' | 'response' | 'stream'

/**
 * `request()`'s options: `fetch`'s, plus `body` (a plain object or array is sent as JSON), `as`, `parse` and `timeout`.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#request
 */
export type RequestOptions = Omit<RequestInit, 'body'> & {
  /** What `fetch` takes, or a plain object or array: sent as JSON, with `Content-Type: application/json` unless set. */
  body?: BodyInit | Record<string, unknown> | unknown[] | null
  /** What to read from the response; by default its `Content-Type` decides. */
  as?: ReadAs
  /** Your own reader per content type (`'application/x-ndjson'`, without parameters), ahead of the built-in ones. */
  parse?: Record<string, (res: Response) => unknown>
  /** Abort after this many ms, with a `TimeoutError` (on top of `signal`). */
  timeout?: number
}

/**
 * The error a non-2xx response throws: its `status`, and its body read like a success's (`data`).
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#request
 */
export type ResponseError = Error & { status: number; data: unknown }

const read = (res: Response, as: ReadAs | undefined, parse: RequestOptions['parse'], head?: boolean): unknown => {
  const type = res.headers.get('content-type')?.split(';')[0]!.trim().toLowerCase() ?? ''
  const own = parse?.[type]
  if (own) return own(res)
  if (as === 'response') return res
  if (as === 'stream') return res.body
  if (as) return res[as]()
  if (res.status === 204 || head) return undefined // no body, whatever its type says
  if (type === 'application/json' || type.endsWith('+json')) return res.json()
  return type.startsWith('text/') || type.endsWith('xml') ? res.text() : res.blob()
}

/** What `request()` resolves to for each built-in `as` (without `parse`, which can read anything). */
type ReadResult = { text: string; blob: Blob; arrayBuffer: ArrayBuffer; formData: FormData; response: Response; stream: ReadableStream<Uint8Array> | null }

/**
 * `fetch`, then the response read by its `Content-Type` (or as `as` says). A response that isn't 2xx throws an Error
 * naming the URL and status, with `status` and the error body (`data`), so a resource's `retry` and `error` see it.
 *
 * @param options `fetch`'s options, plus `body` (a plain object or array goes as JSON), `as`, `parse`, `timeout`.
 * @example
 * ```ts
 * const csv = await request<string>('/api/export', { as: 'text', timeout: 10_000 })
 * await request(`/api/posts/${id}`, { method: 'PATCH', body: { title } })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#request
 */
export function request<A extends keyof ReadResult>(url: string | URL, options: RequestOptions & { as: A; parse?: undefined }): Promise<ReadResult[A]>
export function request<T = any>(url: string | URL, options?: RequestOptions): Promise<T>
// `send`: how the request goes out; upload() passes XMLHttpRequest's (not in the overloads, so not public).
export async function request(url: string | URL, options: RequestOptions = {}, send: (url: string | URL, init: RequestInit) => Promise<Response> = fetch): Promise<unknown> {
  const { as, parse, timeout, body, ...init } = options
  if (body !== undefined) {
    const plain = body !== null && typeof body === 'object' && (Array.isArray(body) || [Object.prototype, null].includes(Object.getPrototypeOf(body)))
    if (plain) {
      const headers = new Headers(init.headers)
      if (!headers.has('content-type')) headers.set('content-type', 'application/json')
      Object.assign(init, { body: JSON.stringify(body), headers })
    } else (init as RequestInit).body = body as BodyInit | null
  }
  if (timeout !== undefined) init.signal = AbortSignal.any([AbortSignal.timeout(timeout), ...(init.signal ? [init.signal] : [])])
  const res = await send(url, init as RequestInit)
  if (!res.ok) {
    // Read it (so the request ends: a browser keeps an unread body's request open), and keep it: a 422's errors.
    const data = await Promise.resolve().then(() => read(res, as === 'response' || as === 'stream' ? 'text' : undefined, parse)).catch(() => undefined)
    throw Object.assign(new Error(`${url}: ${res.status} ${res.statusText}`.trim()), { status: res.status, data })
  }
  return read(res, as, parse, init.method?.toUpperCase() === 'HEAD')
}

/**
 * `request()` reading JSON whatever the `Content-Type`. A non-2xx response throws (with `status` and `data`).
 * @example
 * ```ts
 * const me = resource(({ signal }) => json<User>('/api/me', { signal }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#json
 */
export const json = <T = any>(url: string | URL, options?: RequestOptions): Promise<T> => request<T>(url, { ...options, as: 'json' })

/**
 * `request()` reading text whatever the `Content-Type`. A non-2xx response throws (with `status` and `data`).
 * @example
 * ```ts
 * const readme = resource(({ signal }) => text('/README.md', { signal }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#text
 */
export const text = (url: string | URL, options?: RequestOptions): Promise<string> => request<string>(url, { ...options, as: 'text' })

// ---- Streams and uploads (#1612): each its own export, so an island that doesn't use them doesn't ship them ----

/**
 * What events() and ndjson() read: a URL (requested with request()), or a body already fetched.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#events
 */
export type StreamSource = string | URL | Response | ReadableStream<Uint8Array> | null

/**
 * One server-sent event: its `event` ('message' when the frame names none), `data` (its data lines joined with
 * newlines: JSON.parse it for an object) and `id` (the last id the stream sent).
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#events
 */
export type ServerSentEvent = { event: string; data: string; id: string }

/** A source's lines as they arrive (\n, \r\n or \r); the body is cancelled once the reader stops early. */
async function* lines(source: StreamSource, options?: RequestOptions): AsyncGenerator<string> {
  const body = typeof source === 'string' || source instanceof URL ? await request(source, { ...options, as: 'stream' }) : source instanceof Response ? source.body : source
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  // A chunk that ended on \r: its line is yielded at once, and a \n the next chunk starts with belongs to it (\r\n).
  let cr = false
  try {
    for (;;) {
      const { done, value } = await reader.read()
      buf += decoder.decode(value, { stream: !done })
      if (cr && buf) (buf = buf[0] === '\n' ? buf.slice(1) : buf), (cr = false)
      for (let m; (m = /\r\n|\r|\n/.exec(buf));) {
        yield buf.slice(0, m.index)
        buf = buf.slice(m.index + m[0].length)
        cr = m[0] === '\r' && !buf
      }
      if (done) {
        if (buf) yield buf
        return
      }
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}

/**
 * Server-sent events from a URL (fetch, so any method and body: `{ method: 'POST', body }`), or from a body already
 * fetched (`api(…, { as: 'stream' })`), as they arrive. A non-2xx answer throws as request() does; leaving the loop
 * (`break`) cancels the request. An unfinished last frame is dropped, as EventSource does.
 * @example
 * ```ts
 * for await (const { event, data } of events('/api/progress')) {
 *   if (event === 'done') break
 *   percent.set(JSON.parse(data).percent)
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#events
 */
export function events(source: StreamSource, options?: RequestOptions): AsyncIterable<ServerSentEvent> {
  return (async function* () {
    let data: string[] = []
    let event = ''
    let id = ''
    for await (const line of lines(source, options)) {
      if (!line) {
        if (data.length) yield { event: event || 'message', data: data.join('\n'), id }
        data = []
        event = ''
        continue
      }
      if (line[0] === ':') continue // a comment (a keep-alive ping)
      const at = line.indexOf(':')
      const field = at < 0 ? line : line.slice(0, at)
      const value = at < 0 ? '' : line.slice(at + (line[at + 1] === ' ' ? 2 : 1))
      if (field === 'data') data.push(value)
      else if (field === 'event') event = value
      else if (field === 'id' && !value.includes('\0')) id = value
    }
  })()
}

/**
 * Newline-delimited JSON (`application/x-ndjson`) from a URL or a fetched body: each line's value as it arrives. Blank
 * lines are skipped; a line that isn't JSON throws, naming its number. Leaving the loop cancels the request.
 * @example
 * ```ts
 * for await (const row of ndjson<Row>('/api/export')) rows.set([...rows(), row])
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#ndjson
 */
export function ndjson<T = any>(source: StreamSource, options?: RequestOptions): AsyncIterable<T> {
  return (async function* () {
    let n = 0
    for await (const line of lines(source, options)) {
      n++
      if (!line.trim()) continue
      try {
        yield JSON.parse(line) as T
      } catch (err) {
        throw new Error(`ndjson: line ${n}: ${(err as Error).message}`, { cause: err })
      }
    }
  })()
}

/**
 * `upload()`'s options: request()'s, plus `onProgress`, told how much of the body has been sent (`total` is 0 when
 * the browser can't tell).
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#upload
 */
export type UploadOptions = RequestOptions & { onProgress?: (progress: { loaded: number; total: number }) => void }

/**
 * request() with upload progress: sent with XMLHttpRequest, as fetch can't report it, then read the same way (a
 * non-2xx answer throws with `status` and `data`). The body can be anything XMLHttpRequest sends (a File, Blob,
 * FormData, string) or a plain object (as JSON), not a stream. `signal` and `timeout` abort it.
 * @example
 * ```ts
 * await upload(signedUrl, { method: 'PUT', body: file, headers: { 'content-type': file.type }, onProgress: ({ loaded, total }) => total && sent.set(loaded / total) })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#upload
 */
export function upload<T = any>(url: string | URL, options: UploadOptions = {}): Promise<T> {
  const { onProgress, ...rest } = options
  const send = (to: string | URL, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    const { signal } = init
    if (signal?.aborted) return reject(signal.reason)
    // XMLHttpRequest always follows redirects, can't leave out same-origin cookies, and can't keep to same-origin
    // (it sends cross-origin under CORS): refused, rather than sending the body somewhere the caller ruled out.
    if ((init.redirect && init.redirect !== 'follow') || init.credentials === 'omit' || init.mode === 'same-origin')
      return reject(new TypeError("upload() can't honour this redirect, credentials or mode"))
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const settle = () => signal?.removeEventListener('abort', abort)
    xhr.open(init.method ?? 'GET', String(to))
    new Headers(init.headers).forEach((value, key) => xhr.setRequestHeader(key, value))
    xhr.responseType = 'blob'
    xhr.withCredentials = init.credentials === 'include'
    if (onProgress) xhr.upload.addEventListener('progress', (e) => onProgress({ loaded: e.loaded, total: e.lengthComputable ? e.total : 0 }))
    xhr.onload = () => {
      settle()
      const headers = new Headers()
      for (const line of xhr.getAllResponseHeaders().split(/\r?\n/)) {
        const at = line.indexOf(':')
        if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim())
      }
      // A Response can't hold a body for these statuses.
      resolve(new Response([204, 205, 304].includes(xhr.status) ? null : (xhr.response as Blob), { status: xhr.status, statusText: xhr.statusText, headers }))
    }
    xhr.onerror = () => { settle(); reject(new TypeError(`${to}: network error`)) }
    xhr.onabort = () => { settle(); reject(signal?.reason ?? new DOMException('The upload was aborted', 'AbortError')) }
    xhr.send((init.body ?? null) as XMLHttpRequestBodyInit | null)
  })
  return (request as (url: string | URL, options: RequestOptions, send: typeof fetch) => Promise<T>)(url, rest, send as typeof fetch)
}

// ---- api(): endpoints called by their route, typed through .clarusjs/endpoints.d.ts (#1594) ----

/**
 * Every endpoint's route → its handlers, filled by the `.clarusjs/endpoints.d.ts` that `clarusjs check` and the dev
 * server write. Empty without it: `api()` then takes any route.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#api
 */
export interface Endpoints {}

type Method = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS'
type Known = [keyof Endpoints] extends [never] ? false : true
/**
 * A route `api()` takes: one of the generated endpoints, or any string without them.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#api
 */
export type EndpointRoute = Known extends true ? keyof Endpoints & string : string
// HEAD as the server answers it: an endpoint's own, or its GET's (without the body).
type MethodOf<R> = R extends keyof Endpoints ? (keyof Endpoints[R] & Method) | ('GET' extends keyof Endpoints[R] ? 'HEAD' : never) : Method
type HandlerOf<R, M> = R extends keyof Endpoints ? M extends keyof Endpoints[R] ? Endpoints[R][M] : M extends 'HEAD' ? HandlerOf<R, 'GET'> : never : never
// A defineHandler() handler's schemas and answer, from its type; a plain RequestHandler has neither.
type IO<H> = H extends { readonly ' io'?: infer T } ? NonNullable<T> : never
type Schemas<H> = [IO<H>] extends [never] ? never : IO<H> extends { schemas: infer S } ? S : never

// The params a route's file name gives: [id] → id, [...rest] and [[...rest]] → rest.
type ParamKeys<R> = R extends `${string}[${infer K}]${infer Rest}` ? (K extends `[...${infer N}` ? N : K extends `...${infer N}` ? N : K) | ParamKeys<Rest> : never
// An optional catch-all ([[...rest]]) may be left out: its empty value is its folder. A name a required segment also
// uses stays required.
type OptionalKeys<R> = R extends `${string}[[...${infer N}]]${infer Rest}` ? N | OptionalKeys<Rest> : never
type RequiredKeys<R> = R extends `${string}[${infer K}]${infer Rest}` ? (K extends `[${string}` ? never : K extends `...${infer N}` ? N : K) | RequiredKeys<Rest> : never
type OnlyOptional<R> = Exclude<OptionalKeys<R>, RequiredKeys<R>>
type ParamMap<R> = { [K in Exclude<ParamKeys<R>, OnlyOptional<R>>]: string | number } & { [K in OnlyOptional<R>]?: string | number }
type Loose<T> = unknown extends T ? string | number | boolean : T
type Fields<T> = unknown extends T ? Record<string, string | number | boolean | (string | number | boolean)[] | undefined> : { [K in keyof T]: Loose<T[K]> }
type Opt<K extends string, T> = {} extends T ? { [P in K]?: T } : { [P in K]: T }
// A body may be left out only when its schema takes undefined (the server checks undefined, not {}); form data is sent as
// the server reads it, so it goes too.
type Body<T> = undefined extends T ? { body?: T | FormData } : { body: T | FormData }
type QueryValue = string | number | boolean | undefined | (string | number | boolean)[]
type InputOf<S, K extends 'params' | 'query' | 'body'> = S extends { [P in K]: infer X } ? X extends { readonly '~standard': { readonly types?: infer T } } ? NonNullable<T> extends { readonly input: infer I } ? I : unknown : unknown : never

/**
 * What `api()` sends: `params` (the route's), `query` and `body`, typed by the endpoint's schemas when it's an
 * `defineHandler()`; values a schema coerces (`z.coerce.number()`) take strings, numbers or booleans.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#api
 */
export type ApiInput<R, M> = Known extends false ? { params?: Record<string, string | number>; query?: Record<string, QueryValue>; body?: RequestOptions['body'] }
  : Schemas<HandlerOf<R, M>> extends never
    ? Opt<'params', [ParamKeys<R>] extends [never] ? {} : ParamMap<R>> & { query?: Record<string, QueryValue>; body?: RequestOptions['body'] }
    : Opt<'params', [ParamKeys<R>] extends [never] ? {} : ParamMap<R> & ([InputOf<Schemas<HandlerOf<R, M>>, 'params'>] extends [never] ? {} : Fields<InputOf<Schemas<HandlerOf<R, M>>, 'params'>>)>
      & ([InputOf<Schemas<HandlerOf<R, M>>, 'query'>] extends [never] ? { query?: Record<string, QueryValue> } : Opt<'query', Fields<InputOf<Schemas<HandlerOf<R, M>>, 'query'>>>)
      & ([InputOf<Schemas<HandlerOf<R, M>>, 'body'>] extends [never] ? { body?: undefined } : Body<InputOf<Schemas<HandlerOf<R, M>>, 'body'>>)

/**
 * The data a value becomes once sent as JSON and read back: a `Date` (or anything with `toJSON()`) its JSON, a `Map` or
 * `Set` `{}`, functions, symbols and `undefined` left out of objects (`null` in arrays).
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#serialize
 */
export type Serialize<T> = 0 extends 1 & T ? any : unknown extends T ? unknown
  : T extends { toJSON(...args: any[]): infer J } ? Serialize<J>
  : T extends string | number | boolean | null ? T
  : T extends undefined | symbol | ((...args: any[]) => unknown) ? never
  : T extends ReadonlyMap<unknown, unknown> | ReadonlySet<unknown> ? {}
  // An array of any length without a first element (Date[], an interface extending Array) is an array of its items;
  // a tuple, with or without a rest element, is mapped (#1601).
  : T extends readonly unknown[] ? number extends T['length'] ? '0' extends keyof T ? [Extra<T>] extends [never] ? Mapped<T> : Item<T[number]>[] : Item<T[number]>[]
    : [Extra<T>] extends [never] ? Mapped<T> : Built<T>
  : T extends object ? Flat<{ [K in keyof T as K extends symbol ? never : Left<T[K]> extends 'kept' ? K : never]: Serialize<T[K]> }
    & { [K in keyof T as K extends symbol ? never : Left<T[K]> extends 'maybe' ? K : never]?: Serialize<Exclude<T[K], Gone>> }>
  : never
type Gone = undefined | symbol | ((...args: any[]) => unknown)
// An array's element: JSON writes undefined, symbols and functions there as null. A tuple stays a tuple (#1601).
type Item<U> = U extends Gone ? null : Serialize<U>
// An array or tuple, mapped: a tuple stays a tuple, with its optional and rest elements (#1601). One with extra
// properties (which JSON drops) is rebuilt element by element up to its length instead.
type Mapped<E extends readonly unknown[]> = { -readonly [K in keyof E]: Item<E[K]> }
type Extra<T> = Exclude<keyof T, keyof unknown[] | `${number}`>
type Built<T extends readonly unknown[], A extends unknown[] = []> = A['length'] extends T['length'] ? A : Built<T, [...A, Item<T[A['length']]>]>
// What JSON does with a property's value: keeps it, leaves it out, or (a union with undefined or a function) either.
type Left<V> = 0 extends 1 & V ? 'kept' : [Exclude<V, Gone>] extends [never] ? 'gone' : [Extract<V, Gone>] extends [never] ? 'kept' : 'maybe'
type Flat<T> = { [K in keyof T]: T[K] }

/**
 * What `api()` resolves to: a `defineHandler()`'s data as JSON gives it back (`undefined` for nothing, and for HEAD); `unknown` for a plain handler or one that returns only a `Response`.
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#api
 */
export type ApiOutput<R, M> = Known extends false ? any : M extends 'HEAD' ? undefined : [IO<HandlerOf<R, M>>] extends [never] ? unknown : IO<HandlerOf<R, M>> extends { returns: infer T } ? Answer<Exclude<Awaited<T>, Response>> : unknown
// Data as JSON gives it back; nothing returned is a 204 (undefined); only a Response: unknown.
type Answer<X> = [X] extends [never] ? unknown : Serialize<Exclude<X, undefined | void>> | (undefined extends X ? undefined : never)

// The answer is the endpoint's data: to read it another way (as, parse), use request().
type ApiOptions = Omit<RequestOptions, 'body' | 'method' | 'as' | 'parse'> & { as?: undefined; parse?: undefined }

/**
 * Calls an endpoint by its route: `params` put in (encoded), `query` as the query string (an array repeats its key),
 * `body` sent as `request()` sends it (an object as JSON), under the site's base. With the generated
 * `.clarusjs/endpoints.d.ts`, the route, method and input are checked against the endpoint, and the answer is typed.
 * A non-2xx answer throws like `request()`: a 400 from `defineHandler()` has the problem details as `data`.
 * @example
 * ```ts
 * const { user } = await api('/api/users/[id]', 'PATCH', { params: { id: 7 }, body: { name: 'Ada' } })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/fetch#api
 */
export function api<R extends EndpointRoute, M extends MethodOf<R>>(route: R, method: M, ...args: {} extends ApiInput<R, M> ? [input?: ApiInput<R, M>, options?: ApiOptions] : [input: ApiInput<R, M>, options?: ApiOptions]): Promise<ApiOutput<R, M>>
export function api(route: string, method: string, input: { params?: Record<string, unknown>; query?: Record<string, QueryValue>; body?: RequestOptions['body'] } = {}, options: RequestOptions = {}): Promise<unknown> {
  const query = new URLSearchParams()
  for (const [k, v] of Object.entries(input.query ?? {})) for (const x of Array.isArray(v) ? v : v === undefined ? [] : [v]) query.append(k, String(x))
  const base = sitePrefix((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/')
  const qs = String(query) // not query.size: older browsers lack it
  return request(base + fillRoute(route, input.params ?? {}) + (qs ? `?${qs}` : ''), { ...options, as: undefined, parse: undefined, method, body: input.body })
}
