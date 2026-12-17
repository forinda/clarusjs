// A change in place to a state (#1299, #839 C1): the compiler turns `form.addr.city = c`, `items.push(x)` and
// `delete form.a` into a copy along the path, so the state gets a new value (and what reads it updates) while
// everything off the path keeps its identity (a @for's other rows see the same items and do nothing).
import { derived, untrack, type Signal } from './signals.ts'

// An array, Map, Set or plain object is copied; anything else (a Date, a class instance) is changed in place, as
// written: copying it would lose what it holds privately. Its parents are still copied, so the state is new.
// ponytail: an array is copied by its elements (holes and length kept); an own property besides them (Object.assign([],
// { total })) isn't: finding one means walking every key, on every write to a list. Keep such fields in an object.
const copy = (v: any): any =>
  Array.isArray(v) ? v.slice() : v instanceof Map ? new Map(v) : v instanceof Set ? new Set(v)
    // A spread defines own fields (an own "__proto__" stays a field); a null-prototype object keeps its null.
    : v && Object.getPrototypeOf(v) == Object.prototype ? { ...v } : v && Object.getPrototypeOf(v) === null ? Object.assign(Object.create(null), v) : v

/**
 * @internal `root` copied along `keys`, with `f` run on the last copy: [the new root, what `f` gave back].
 * The server's form (its states are plain variables).
 */
export function at(root: any, keys: unknown[], f: (o: any) => unknown): [unknown, unknown] {
  let r: unknown
  const go = (v: any, i: number): any => {
    const c = copy(v)
    if (i < keys.length) c[keys[i] as PropertyKey] = go(v[keys[i] as PropertyKey], i + 1)
    else r = f(c)
    return c
  }
  return [go(root, 0), r]
}

/**
 * @internal The browser's form: `s` written with its value copied along `keys` and `f` run on the last copy, giving
 * back what `f` did (`items.push(x)`'s length). It reads `s` without following it: an effect that pushes onto a state
 * doesn't run again for its own write.
 */
export function write(s: Signal<any>, keys: unknown[], f: (o: any) => unknown): unknown {
  const [v, r] = at(untrack(s.get), keys, f)
  s.set(v)
  return r
}

/**
 * One part of a writable signal (a store, a shared store, a model, another lens), as a signal of its own. Reading it
 * follows only that part: what reads it runs when the part changes, not when the rest does. Writing it sets a copy of
 * the signal's value along the path, so everything else keeps its identity. Arrays, Maps, Sets and plain objects are
 * copied; a Date or class instance is changed in place, and an array's own properties besides its elements aren't kept.
 * In an island's script, change the island's own state's parts directly instead (`cart.items[0].qty = 2`).
 * @example
 * ```ts
 * // stores/cart.ts
 * export const cart = state({ items: [{ name: 'Tea', qty: 1 }] })
 * export const firstQty = lens(cart, 'items', 0, 'qty')
 * firstQty.set(2) // cart is now { items: [{ name: 'Tea', qty: 2 }] }, a new object along that path
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/runtime#lens
 */
export function lens<T, A extends keyof T>(s: Signal<T>, a: A): Signal<T[A]>
export function lens<T, A extends keyof T, B extends keyof T[A]>(s: Signal<T>, a: A, b: B): Signal<T[A][B]>
export function lens<T, A extends keyof T, B extends keyof T[A], C extends keyof T[A][B]>(s: Signal<T>, a: A, b: B, c: C): Signal<T[A][B][C]>
export function lens<T, A extends keyof T, B extends keyof T[A], C extends keyof T[A][B], D extends keyof T[A][B][C]>(s: Signal<T>, a: A, b: B, c: C, d: D): Signal<T[A][B][C][D]>
export function lens(s: Signal<any>, ...keys: PropertyKey[]): Signal<unknown> {
  // A part that isn't there (a missing item) reads as undefined, as `?.` does.
  const at = (v: any) => keys.reduce((o, k) => o?.[k], v)
  const part = derived(() => at(s.get()))
  return {
    get: part.get,
    // The same value writes nothing: the signal's other readers don't run.
    set: (v) => { if (!Object.is(at(untrack(s.get)), v)) write(s, keys.slice(0, -1), (o) => { o[keys.at(-1)!] = v }) },
    get initial() { return at(s.initial) },
  }
}

/**
 * A @for row's index now, by its key (#1318). `at` gives the list, the row's index and its item, read untracked: a write
 * in an effect doesn't make it follow the list it changes (#1331 review). @internal
 */
export function row<T>(at: () => [readonly T[], number, T], key: (x: T) => unknown): number {
  const [list, i, item] = untrack(at)
  const k = key(item)
  if (i in list && Object.is(key(list[i]!), k)) return i
  const j = list.findIndex((x) => Object.is(key(x), k))
  return j < 0 ? i : j
}
