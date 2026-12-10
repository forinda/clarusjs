// A change in place to a state (#1299, #839 C1): the compiler turns `form.addr.city = c`, `items.push(x)` and
// `delete form.a` into a copy along the path, so the state gets a new value (and what reads it updates) while
// everything off the path keeps its identity (a @for's other rows see the same items and do nothing).
import { untrack, type Signal } from './signals.ts'

// An array, Map, Set or plain object is copied; anything else (a Date, a class instance) is changed in place, as
// written: copying it would lose what it holds privately. Its parents are still copied, so the state is new.
const copy = (v: any): any =>
  Array.isArray(v) ? v.slice() : v instanceof Map ? new Map(v) : v instanceof Set ? new Set(v)
    : v && [Object.prototype, null].includes(Object.getPrototypeOf(v)) ? Object.assign(Object.create(Object.getPrototypeOf(v)), v) : v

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
