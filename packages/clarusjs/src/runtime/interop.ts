// clarusjs/interop: other libraries' stores as clarusjs signals (#884). Its own entry: only islands importing it pay.
import { browser } from './env.ts'
import { onDispose, state, thawed, type Signal } from './signals.ts'

/**
 * What a subscription returns: a stop function (Svelte, nanostores, Zustand, Redux) or { unsubscribe } (RxJS, XState).
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#from
 */
export type Unsubscribe = (() => unknown) | { unsubscribe(): unknown } | void

/**
 * A store `from()` follows: an object with `subscribe(fn)` (Svelte's store contract, nanostores, RxJS, XState, Preact
 * signals, Zustand, Redux), or a producer `(set) => stop`.
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#from
 */
export type Source<S> = { subscribe(fn: (value: S) => void): Unsubscribe } | ((set: (value: S) => void) => Unsubscribe)

/**
 * Options for `from()`: `get` reads the store, `set` writes it, `initial` is the value before it first calls back.
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#from
 */
export interface FromOptions<T> {
  /** Reads the store's value: when made, and on each change. */
  get?(): T
  /** Writes to the store. Without it, a write changes the signal only. */
  set?(value: T): void
  /** The value before the store first calls back, without `get`. */
  initial?: T
}

/**
 * Another library's store as a signal, for `shared()`. It starts from `get()` (or `initial`); in the browser it
 * subscribes until its scope (the island) ends. The server never subscribes.
 * @example
 * ```ts
 * import { from } from 'clarusjs/interop'
 * import { counter } from '../stores/counter.ts' // a Zustand store
 * let n = shared(from(counter, { get: () => counter.getState().n, set: (n) => counter.setState({ n }) }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#from
 */
export function from<T>(source: Source<T>, options?: FromOptions<T>): Signal<T>
// With get, what the store passes its listeners doesn't matter (Redux passes nothing).
export function from<T>(source: Source<any> | { subscribe(fn: () => void): Unsubscribe }, options: FromOptions<T> & { get(): T }): Signal<T>
export function from<T>(source: Source<any> | { subscribe(fn: () => void): Unsubscribe }, { get, set, initial }: FromOptions<T> = {}): Signal<T> {
  const s = thawed(() => state(get ? get() : initial as T)) // never frozen: the library's own objects (#1899)
  const own = s.set // the signal's own write, which a change from the store makes (set, below, writes the store)
  let heard: unknown
  // Not while an island's parent renders its HTML in the browser (#1897): the island subscribes when it attaches
  if (browser && !(globalThis as { __clRender?: number }).__clRender) {
    // A store calling back now (or echoing a write) gives the value s has already: Object.is makes it no change.
    // An effect that throws on the change is reported, not thrown into the store's own listener loop (#1898): its other
    // listeners (other islands) still run, and the store's setState() caller doesn't get an island's error
    const fn = (v?: T) => { try { own(get ? get() : heard = v as T) } catch (x) { (globalThis.reportError ?? console.error)(x) } }
    const stop = typeof source == 'function' ? source(fn) : source.subscribe(fn)
    onDispose(() => (typeof stop == 'function' ? stop() : stop?.unsubscribe()))
  }
  // A write goes to the store, then s takes what the store made of it (its change may come later, or not at all).
  // Without get, a value the store sent back during the write wins (s marks "nothing heard").
  // The signal itself, with its set() replaced, not a copy (#1903): persist() and the server's request scope know it by
  // identity, so a cookie's seed set on it is the one each request reads
  if (set) {
    s.set = (v) => (heard = s, set(v), own(get ? get() : heard == s ? v : heard as T))
  }
  return s
}
