/**
 * clarusjs/fetch/cache: tools on top of the keyed cache of `clarusjs/fetch`, in their own module so a page that only
 * fetches pays nothing for them (#838 P1, P2). Built on fetch's public functions only.
 * @module
 */
import { invalidate, prefetch, resource, setData, type CacheKey, type KeyPrefix, type Resource, type ResourceOptions } from './index.ts'

/**
 * A query: its name and fetcher in one place, for every island. Keys are `[name, ...arguments]`.
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#query
 */
export type Query<A extends unknown[], T> = {
  /** A resource of this query, for the arguments `args()` gives (`null`, `undefined` or `false`: none yet). */
  resource(args: () => A | null | undefined | false, options?: Omit<ResourceOptions<T>, 'key'>): Resource<T>
  /** Fetch these arguments' answer ahead of time, unless it's cached and fresh. */
  prefetch(...args: A): Promise<void>
  /** Set these arguments' cached answer, as `setData()`. */
  setData(args: A, value: T | ((prev: T | undefined) => T)): void
  /** Mark stale every answer of this query whose arguments start with these (none: all of them), as `invalidate()`. */
  invalidate(...args: Partial<A>): void
}

/**
 * Define a query once: a name and a fetcher of some arguments, with the options its resources share. Its resources,
 * `prefetch`, `setData` and `invalidate` take the arguments, and are typed by the fetcher's answer.
 * @example
 * ```ts
 * // src/queries.ts
 * export const user = query('user', (id: number, { signal }) => json<User>(`/api/users/${id}`, { signal }), { stale: 30_000 })
 * // an island
 * const u = user.resource(() => [props.id])
 * user.setData([7], (u) => ({ ...u!, name }))
 * ```
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#query
 */
export function query<A extends unknown[], T>(
  name: string,
  fetcher: (...args: [...A, { signal: AbortSignal }]) => T | Promise<T>,
  options: Omit<ResourceOptions<T>, 'key' | 'initial'> = {},
): Query<A, T> {
  const key = (args: unknown[]) => [name, ...args] as CacheKey
  return {
    resource: (args, own = {}) => resource(({ signal }) => {
      const a = args()
      return a ? fetcher(...a, { signal }) : undefined
    }, { ...options, ...own, key: () => { const a = args(); return a && key(a) } }),
    prefetch: (...args) => prefetch(key(args), ({ signal }) => fetcher(...args, { signal })),
    setData: (args, value) => setData(key(args), value),
    invalidate: (...args) => invalidate(key(args) as KeyPrefix),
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
 * setIn(['records', { page }], ['rows', i, 'name'], 'Ada')
 * setIn(['user', 7], ['tags'], (tags: string[]) => [...tags, 'new'])
 * ```
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#setin
 */
export function setIn(key: CacheKey, path: readonly PropertyKey[], value: unknown): void {
  setData(key, (prev: unknown) => at(prev, path, value))
}
