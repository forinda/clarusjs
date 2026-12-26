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
  /** The cache key of these params' answer: `[name, params]`, or `[name]` without params. */
  key(params: P): CacheKey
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
  return {
    // No params: a falsy key, so the resource is not ready and its fetcher never runs. Async: a sync false or null is
    // an answer, as prefetch() stores it, not resource()'s "not ready".
    resource: (params, own = {}) => resource(async ({ signal }) => fetcher(params() as P, { signal }), {
      ...options, ...own, key: () => { const p = params(); return p !== null && p !== false && key(p) },
    }),
    prefetch: (p) => prefetch(key(p), ({ signal }) => fetcher(p, { signal })),
    setData: (p, value) => setData(key(p), value),
    invalidate: (p) => invalidate(key(p as P) as KeyPrefix), // no params: [name], every answer of the query
    key,
  }
}

/**
 * On the server (`load()`, `<script server>`): send `value` to the browser as the cached answer of `query` for
 * `params`, in the page's data block. A resource of that query and those params starts from it with no request, and
 * it replaces an answer the tab cached before the page was rendered. Elsewhere (the browser, outside a page render)
 * it does nothing.
 * @example
 * ```ts
 * import { json } from 'clarusjs/fetch'
 * import { query, seed } from 'clarusjs/fetch/cache'
 * type User = { id: number; name: string }
 * const user = query('user', (id: number, { signal }) => json<User>(`/api/users/${id}`, { signal }))
 * // src/pages/users/[id].load.ts: the user the page renders, sent for the browser's cache too
 * export async function load({ params }: { params: { id: string } }) {
 *   const u: User = { id: Number(params.id), name: 'Ada' } // from your database
 *   seed(user, u.id, u)
 *   return { user: u }
 * }
 * ```
 * @stability experimental
 * @see https://clarusjs.com/reference/fetch#seed
 */
export function seed<P, T>(query: Query<P, T>, params: P, value: T): void {
  ;(globalThis as { __clScope?: { seed?(key: unknown[], value: unknown): void } }).__clScope?.seed?.(query.key(params) as unknown[], value)
}

/** A copy of `value` with `path` set to `next` (a function: of the value there), copied only along the path. */
const at = (value: unknown, [step, ...rest]: readonly (string | number)[], next: unknown): unknown => {
  if (step === undefined) return typeof next === 'function' ? next(value) : next
  const from = (value ?? (typeof step === 'number' ? [] : {})) as Record<PropertyKey, unknown>
  // Own data only: a "__proto__" step is a key of the data, as JSON has it, never the object's prototype (a spread and a
  // computed key both define, never set). An array's steps are assigned: its length too; "__proto__" is no index of one.
  const v = at(Object.hasOwn(from, step) ? from[step] : undefined, rest, next)
  if (!Array.isArray(from)) return { ...from, [step]: v }
  const copy = [...from] as unknown as Record<string | number, unknown>
  if (step !== '__proto__') copy[step] = v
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
export function setIn(key: CacheKey, path: readonly (string | number)[], value: unknown): void {
  setData(key, (prev: unknown) => at(prev, path, value))
}
