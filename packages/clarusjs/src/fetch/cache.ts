/**
 * clarusjs/fetch/cache: tools on top of the keyed cache of `clarusjs/fetch`, in their own module so a page that only
 * fetches pays nothing for them (#838 P1, P2). Built on fetch's public functions only.
 * @module
 */
import { invalidate, prefetch, resource, setData, type CacheKey, type KeyPrefix, type Resource, type ResourceOptions } from './index.ts'

/**
 * A query: its name and fetcher in one place, for every island. Keys are `[name, params]`, or `[name]` without params.
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#query
 */
export type Query<P, T> = {
  /** A resource of this query, for the params `params()` gives (`null` or `false`: none yet, no request). */
  resource(params: () => P | null | false, options?: Omit<ResourceOptions<T>, 'key'>): Resource<T>
  /** Fetch these params' answer ahead of time, unless it's cached and fresh. */
  prefetch(params: P): Promise<void>
  /** Set these params' cached answer, as `setData()`. */
  setData(params: P, value: T | ((prev: T | undefined) => T)): void
  /** Mark stale the answer for these params, or with none every answer of this query, as `invalidate()`. */
  invalidate(params?: P): void
}

/**
 * Define a query once: a name and a fetcher of its params (one value: an id, an object), with the options its
 * resources share. Its resources, `prefetch`, `setData` and `invalidate` take the params, typed by the fetcher.
 * @example
 * ```ts
 * import { json } from 'clarusjs/fetch'
 * type User = { id: number; name: string }
 * export const user = query('user', (id: number, { signal }) => json<User>(`/api/users/${id}`, { signal }), { stale: 30_000 })
 * // in an island
 * const u = user.resource(() => 7)
 * user.setData(7, (u) => ({ ...u!, name: 'Ada' }))
 * user.invalidate(7)
 * ```
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#query
 */
export function query<P, T>(
  name: string,
  fetcher: (params: P, ctx: { signal: AbortSignal }) => T | Promise<T>,
  options: Omit<ResourceOptions<T>, 'key' | 'initial'> = {},
): Query<P, T> {
  const key = (p: P) => (p === undefined ? [name] : [name, p]) as CacheKey
  const none = (p: P | null | false): p is null | false => p === null || p === false
  return {
    resource: (params, own = {}) => resource(({ signal }) => {
      const p = params()
      return none(p) ? undefined : fetcher(p, { signal })
    }, { ...options, ...own, key: () => (none(params()) ? null : key(params() as P)) }),
    prefetch: (p) => prefetch(key(p), ({ signal }) => fetcher(p, { signal })),
    setData: (p, value) => setData(key(p), value),
    invalidate: (p) => invalidate(key(p as P) as KeyPrefix), // no params: [name], every answer of the query
  }
}

/** A copy of `value` with `path` set to `next` (a function: of the value there), copied only along the path. */
const at = (value: unknown, [step, ...rest]: readonly PropertyKey[], next: unknown): unknown => {
  if (step === undefined) return typeof next === 'function' ? next(value) : next
  const from = (value ?? (typeof step === 'number' ? [] : {})) as Record<PropertyKey, unknown>
  const copy = Array.isArray(from) ? [...from] : { ...from }
  // Own data only: a "__proto__" step is a key of the data, as JSON has it, never the object's prototype
  const inner = Object.hasOwn(from, step) ? from[step] : undefined
  Object.defineProperty(copy, step, { value: at(inner, rest, next), enumerable: true, writable: true, configurable: true })
  return copy
}

/**
 * Change one place in a cached answer: `path` from the top (keys and indexes), and the new value or a function of the
 * old one. Only the objects along the path are copied, so everything else keeps its identity.
 * @example
 * ```ts
 * setIn(['items', { page: 1 }], ['rows', 0, 'name'], 'Ada')
 * setIn(['user', '7'], ['tags'], (tags: string[]) => [...tags, 'new'])
 * ```
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#setin
 */
export function setIn(key: CacheKey, path: readonly PropertyKey[], value: unknown): void {
  setData(key, (prev: unknown) => at(prev, path, value))
}
