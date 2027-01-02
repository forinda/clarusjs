import { modeFor, type ModeTable } from './modes.ts'
import { isUpgrade, privately } from './private.ts'
import { hosts } from './wait-until.ts'
import { AsyncLocalStorage } from 'node:async_hooks'
import { refIn, toBrowser, type Table } from '../runtime/server.ts'
import { checkData, checkPage } from './data-check.ts'
import { maskRaw, swapRegion } from './swap.ts'
import './data-check.ts'
import { completeHead, fragmentTags, renderTag, withPageTags, type HeadOptions, type SiteOptions } from './head.ts'
import { escape } from '../runtime/html.ts'

const DATA = '__data.json'
const FRAG = 'index.frag.html'
/** JSON that is safe inside a <script> element and in any HTML context: '<' never appears raw. */
const safeJson = (json: string) => json.replace(/</g, '\\u003c')

// The fetch handler: Request → Response. Same function for dev, per-request SSR and (later) build-time prerender.

type PageModule = { render(props?: object, slots?: undefined, opts?: { route: { path: string; params: Record<string, string> }; l?: 1 }): string | Promise<string> }

/**
 * Each render's component loader data (#97), read by loaded() (runtime/server.ts) across awaits (#430). One per process,
 * as the stores below: a built server bundles this module, and an app's own import of clarusjs/server loads a second
 * copy from node_modules, which must not take loaded()'s store away from the renders (#1816).
 */
// What escape() wrote, back (an attribute's value read from the server's own HTML)
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
const unescapeAttr = (value: string) => value.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ENTITIES[e]!)
const loadedStore = ((globalThis as { __clLoadedStore?: AsyncLocalStorage<Map<string, object>> }).__clLoadedStore ??= new AsyncLocalStorage())
/** Each request's site base, for h() (server/views.ts): per handler, across awaits. */
const viewBase = ((globalThis as { __clViewBase?: AsyncLocalStorage<string> }).__clViewBase ??= new AsyncLocalStorage<string>())
// Which built server's views a request renders (#2224): its handler's, registered before the handler was made
const viewApp = ((globalThis as { __clViewApp?: AsyncLocalStorage<string | undefined> }).__clViewApp ??= new AsyncLocalStorage<string | undefined>())
/**
 * Each request's store values (SEC: stores are module-level, so one process serves them to every visitor). Inside a
 * request a store reads and writes its own copy; outside one (module set-up, a timer), the one shared value.
 * runtime/signals.ts reads this through `__clScope`, so the browser runtime carries no Node API.
 */
const stores = ((globalThis as { __clStores?: AsyncLocalStorage<Map<object, unknown>> }).__clStores ??= new AsyncLocalStorage())
/** #837 P1: a page render's table of shared island data (runtime/server.ts island()), written as the page's data block. */
const pageData = ((globalThis as { __clPageData?: AsyncLocalStorage<Table> }).__clPageData ??= new AsyncLocalStorage())
/** A step of a request in the dev trace (#1655): what ran, its file, how long it took, and whether it answered. @internal */
export type TraceStep = { step: 'handle' | 'guard' | 'around' | 'csrf' | 'load' | 'endpoint' | 'render'; file: string; ms: number; answered: boolean }
// The store key of a request's trace steps: there only when the handler traces (vite dev; server/trace.ts).
const TRACE = {}
// The store key of the first unexpected error a traced request met (handleTrace()).
const FAILED_WITH = {}
const since = (t: number) => Math.round((performance.now() - t) * 100) / 100
/**
 * Runs one step of a request; when it is traced, notes how long it took and whether it answered: it returned a
 * Response (but `passed`'s, handle() handing on resolve()'s). A render answers when nothing else did (server/trace.ts).
 */
/** `run()`'s result, or the Response it threw (#1939): redirect() and error() thrown, as other frameworks have them, answer as returned. */
async function answered<T>(run: () => T | Promise<T>): Promise<T | Response> {
  try { return await run() } catch (err) { if (err instanceof Response) return err; throw err }
}
async function timed<T>(step: TraceStep['step'], file: string, run: () => T | Promise<T>, passed?: () => unknown): Promise<T> {
  const steps = stores.getStore()?.get(TRACE) as TraceStep[] | undefined
  if (!steps) return run()
  const t = performance.now()
  const value = await run()
  steps.push({ step, file, ms: since(t), answered: value instanceof Response && value !== passed?.() })
  return value
}
// A request's own copy of a store's value: plain objects, arrays, Map, Set and Date copied all the way down. A class
// instance or function can't be copied faithfully: it stays shared, frozen.
// ponytail: freezing can't stop a class's own Map or private fields changing; keep stores to plain data.
const copy = (v: unknown, seen = new Map<object, unknown>()): unknown => {
  if (typeof v === 'function') return freeze(v)
  if (!v || typeof v !== 'object') return v
  if (seen.has(v)) return seen.get(v)
  if (v instanceof Date) return new Date(v)
  if (v instanceof Map) {
    const out = new Map()
    seen.set(v, out)
    for (const [k, x] of v) out.set(copy(k, seen), copy(x, seen))
    return out
  }
  if (v instanceof Set) {
    const out = new Set()
    seen.set(v, out)
    for (const x of v) out.add(copy(x, seen))
    return out
  }
  const proto = Object.getPrototypeOf(v)
  if (!Array.isArray(v) && proto !== Object.prototype && proto !== null) return freeze(v)
  const out: Record<string, unknown> = Array.isArray(v) ? [] as never : Object.create(proto)
  seen.set(v, out)
  // Defined, not assigned: an own __proto__ key (JSON.parse makes one) stays a key, not the copy's prototype.
  for (const k of Object.keys(v)) Object.defineProperty(out, k, { value: copy((v as Record<string, unknown>)[k], seen), enumerable: true, writable: true, configurable: true })
  return out
}
const freeze = (v: unknown, seen = new Set<unknown>()): unknown => {
  if (v && (typeof v === 'object' || typeof v === 'function') && !seen.has(v)) {
    seen.add(v)
    Object.freeze(v)
    for (const k of Object.keys(v)) freeze((v as Record<string, unknown>)[k], seen)
  }
  return v
}
;(globalThis as { __clScope?: object }).__clScope ??= {
  // A request's first read takes its own copy, so changing it in place (cart.get().push(x)) stays in that request.
  // A store persist() keeps in a cookie (#836 P4) starts from the request's cookie, when it holds what persist() wrote.
  get: (s: object, shared: unknown) => {
    const own = stores.getStore()
    if (!own) return shared
    if (!own.has(s)) own.set(s, copy(((s as Seeded).__cl_seed?.(own.get(COOKIE) as string | null) ?? { v: shared }).v))
    return own.get(s)
  },
  set: (s: object, v: unknown) => {
    const own = stores.getStore()
    if (!own) return false
    own.set(s, v)
    // #836 P2: a sent store (state(v, { key })) the request set goes into the page's data block
    if ((s as { key?: string }).key) ((own.get(SENT) as Set<object> | undefined) ?? own.set(SENT, new Set()).get(SENT) as Set<object>).add(s)
    else ((own.get(WRITTEN) as Set<object> | undefined) ?? own.set(WRITTEN, new Set()).get(WRITTEN) as Set<object>).add(s)
    return true
  },
  // #836: the value this request set on a store without a key, for the development warning in state() (signals.ts)
  written: (s: object) => {
    const own = stores.getStore()
    return (own?.get(WRITTEN) as Set<object> | undefined)?.has(s) ? { v: own!.get(s) } : undefined
  },
  busy: () => !!stores.getStore(),
  own: () => stores.getStore(), // the request's map, so state() knows the request that made it (#1891)
  copy, // state() keeps its own copy of what other requests start from (#1891)
  data: () => pageData.getStore(), // #837 P1: only in a page render (not a view's, which has no block)
  // #838 P4: seed(): a query's answer for the page's data block, in a page render only
  seed: (key: unknown[], value: unknown) => void pageData.getStore()?.c.push([key, value]),
  // #838: the seed this render wrote for `key` ({ v }, so null and undefined are answers too; undefined: none), for a
  // resource the server renders. The first seed of a key, as the browser keeps (#1878 review). Found through an index
  // of the render's seeds by clarusjs/fetch's key hash, brought up to date with the seeds added since the last look-up.
  seeded: (key: (() => unknown) | undefined, hash: (k: unknown) => string) => {
    const data = pageData.getStore()
    if (!data?.c.length || !key) return
    let k: unknown
    try { k = key() } catch { return } // a key that throws: loading
    if (!k) return
    const index = (seedIndex.get(data) ?? seedIndex.set(data, { n: 0, at: new Map() }).get(data))!
    for (; index.n < data.c.length; index.n++) {
      const [x, v] = data.c[index.n]!
      const h = hash(x)
      if (!index.at.has(h)) index.at.set(h, { v })
    }
    return index.at.get(hash(k))
  },
  cookie: () => stores.getStore()?.get(COOKIE) as string | null | undefined, // the request's Cookie header, for persist()
  // useId(): the next id of the space it's made in: a persisted element's or the swap region's (#1570), else the
  // page's (see handler.fetch). Each space counts from 0 in the request's store map, under its prefix.
  id: () => {
    const own = stores.getStore()!
    const prefix = spaces.getStore() ?? (own.get(PREFIX) as string)
    const n = (own.get(prefix as unknown as object) as number | undefined) ?? 0
    own.set(prefix as unknown as object, n + 1)
    return prefix + n
  },
  // #1570 (persistIds, regionIds): a swap keeps persisted elements, and everything outside the region, with their
  // ids, though the page's render may change by the next visit. Their ids come from spaces new content never uses: a
  // persisted element's from its key and which one with that key it is (the spot the swap gives it), the region's apart.
  space: <T,>(key: string | null, html: () => T): T => {
    const own = stores.getStore()
    if (!own) return html()
    if (key === null) return spaces.run(`${own.get(PREFIX)}r`, html)
    const nth = `cl:p:${key}` as unknown as object
    const n = (own.get(nth) as number | undefined) ?? 0
    own.set(nth, n + 1)
    return spaces.run(`cl-${hash(`\0${key}\0${n}`)}-`, html)
  },
}
// The request's useId() prefix, in its store map: a string, so another copy of this module reads it too.
const PREFIX = 'cl:prefix' as unknown as object
// The sent stores (#836 P2) the request set, for the page's data block.
const SENT = 'cl:sent' as unknown as object
/** Each page render's seeds by key hash (#838), as far as `n` of its list. */
const seedIndex = new WeakMap<object, { n: number; at: Map<string, { v: unknown }> }>()
const WRITTEN = 'cl:written' as unknown as object // the stores without a key this request set (#836)
// The request's Cookie header, for stores persisted in a cookie (runtime/persist.ts sets __cl_seed on them).
const COOKIE = 'cl:cookie' as unknown as object
type Seeded = { __cl_seed?: (cookie: string | null) => { v: unknown } | undefined }
// The id space useId() is in (#1570): its prefix, across awaits.
const spaces = ((globalThis as { __clIdSpaces?: AsyncLocalStorage<string | undefined> }).__clIdSpaces ??= new AsyncLocalStorage<string | undefined>())
/**
 * useId()'s prefix for a page (#1557 review): a hash of its path (without a trailing slash) and query. answer() gives
 * it the page's URL once routing has told a fragment or data request (/index.frag.html, /__data.json) from a page whose
 * param has that name. Each page's ids are then its own: a fragment swap keeps elements from the previous page
 * (everything outside the region) beside the new page's region, and a shared cl-0 would point a label or ARIA
 * reference at the wrong one (persisted elements and the region have spaces of their own: __clScope.space). The page
 * and its fragment render the same ids.
 * ponytail: a 53-bit hash (cyrb53), so two pages share ids only if their URLs hash alike: about 1 in 180 million for a
 * 10,000-page site (birthday bound n²/2^54), and it matters only when both make ids and one's elements outlive the
 * swap. Only the URL itself as the prefix would rule it out, at the cost of long, escaped ids.
 */
function idPrefix(url: string): string {
  const u = new URL(url)
  return `cl-${hash(u.pathname.replace(/\/+$/, '') + u.search)}-`
}
/** cyrb53: a 53-bit hash of `key`, in base 36. */
function hash(key: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}
/** A module loader that runs outside the request: a module's own set-up (a store set as it loads) is everyone's. */
const detached = <M>(loaders: Record<string, () => Promise<M>> | undefined) =>
  loaders && Object.fromEntries(Object.entries(loaders).map(([k, load]) => [k, () => stores.exit(() => outsideRequest(load))]))
type Params = Record<string, string>
/**
 * `[page].load.ts`: data for a route, server only. entries() lists a dynamic route's pages to prerender; load()
 * returns the page's inputs and runs per request on the server, or once per page at build.
 */
type DataModule = {
  entries?(): Params[] | Promise<Params[]>
  load?(context: LoadContext): object | Promise<object>
  /** A server page's form post (#1754): its answer, or with fail() the page again. */
  POST?: RequestHandler
  csrf?: false
}

/**
 * Data a request carries from `handle()` (src/server.ts) to every `load()`, such as the signed-in user. Declare what
 * it holds once, and every loader is checked against it:
 * @example
 * ```ts
 * // src/server.ts
 * declare module 'clarusjs/server' {
 *   interface Locals { user?: { id: string; name: string } }
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#locals
 */
export interface Locals {}

/**
 * Options for `cookies.set()`. Defaults: `path: '/'`, `httpOnly: true`, `sameSite: 'lax'`, and `secure: true` except
 * in the Vite dev server (so development over plain http works everywhere).
 * @stability stable
 * @see https://clarusjs.com/reference/server#cookies
 */
export type CookieOptions = {
  path?: string
  domain?: string
  maxAge?: number
  expires?: Date
  httpOnly?: boolean
  secure?: boolean
  sameSite?: 'lax' | 'strict' | 'none'
  /** Partitioned (CHIPS): kept per top-level site, for a page embedded in other sites. Always Secure. */
  partitioned?: boolean
  /** Which cookies the browser keeps longest when it has too many for the site (Chromium). */
  priority?: 'low' | 'medium' | 'high'
  /**
   * Signed with COOKIE_SECRET (#896·3): the value stays readable, with an HMAC after it, so a changed value, or one
   * moved from another cookie, is caught. Read it back with `get(name, { signed: true })`.
   */
  signed?: boolean
}

/**
 * A request's cookies: read from its `Cookie` header; what's set or deleted goes on the answer as `Set-Cookie`.
 * @example
 * ```ts
 * export function load({ cookies }: LoadContext) {
 *   cookies.set('visited', 'yes', { maxAge: 60 * 60 * 24 })
 *   return { theme: cookies.get('theme') ?? 'light' }
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#cookies
 */
export type Cookies = {
  /** Its value. With `{ signed: true }`, only if its signature verifies against COOKIE_SECRET (undefined otherwise). */
  get(name: string, options?: { signed?: boolean }): string | undefined
  getAll(): Record<string, string>
  set(name: string, value: string, options?: CookieOptions): void
  /** Removes it. Pass the attributes it was set with (a partitioned one needs `partitioned`); set() in this request gave them already. */
  delete(name: string, options?: Omit<CookieOptions, 'maxAge' | 'expires' | 'signed'>): void
}

/**
 * What the host passes with each request (#1613): on Cloudflare, the Worker's `env` (bindings: vars, secrets, R2, KV,
 * D1) and `ctx` (`waitUntil()`); on Netlify, the function's `context` (#2162); on Node, its `req` and `res`
 * (NodePlatform). Type it for your app by augmenting this interface:
 * `declare module 'clarusjs/server' { interface Platform { env: Env } }`.
 * @stability stable
 * @see https://clarusjs.com/reference/server#platform
 */
export interface Platform {}
/**
 * What a page's `load()` gets: its route params, the request, its cookies, the locals `handle()` filled, and `url`,
 * the page's URL (#782): with the query, and without `/index.frag.html` or `/__data.json` when the page is asked for
 * as a fragment or as data. A route built once (not 'server') reads its path but not its query: it is built without
 * one, for everyone.
 *
 * `status(code)` serves the page's own HTML with that status (#1531): 200, or 400 to 599, such as 404 for a record
 * that doesn't exist. On 'server' routes only (a built file is served with 200), and in the page's own load() only
 * (not a layout's or a component's).
 *
 * `cache(value)` sets the answer's Cache-Control (#2154), for a page that's the same for everybody: `public,
 * max-age=60` lets a CDN keep it. It applies to a request without credentials only: one with a Cookie or an
 * Authorization header stays `private, no-store` (unless the value is private itself). A public answer varies by
 * Cookie, and one that sets a cookie is made private. On 'server' routes, in the page's own load() only.
 * @example
 * ```ts
 * // src/pages/users/[id].load.ts
 * export async function load({ params, status }: LoadContext) {
 *   const user = await db.user(params.id)
 *   if (!user) status(404)
 *   return { user }
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#loadcontext
 */
export type LoadContext<P extends RouteParams = Params> = { params: P; request: Request; cookies: Cookies; locals: Locals; url: URL; status(code: number): void; /** This answer's Cache-Control, for a request without credentials (#2154). */ cache(value: string): void; platform?: Platform; /** fetch, with this site's own URLs answered in process: through handle() and guards, with the visitor's cookies (#872). */ fetch: typeof fetch; /** A form post to this page that failed (#1754): its `POST` returned fail(), or a body that failed its schema. */ posted?: Posted }

/**
 * What a folder's `+guard.ts` gets (#457): the page's load() context plus the URL. Return a `Response` (such as
 * `redirect()`) to answer instead of the page, or nothing to go on; it may set `locals` for what runs after it.
 *
 * ```ts
 * // src/pages/admin/+guard.ts
 * export function guard({ locals, url }: GuardContext) {
 *   if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent(url.pathname))
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/auth
 */
export type GuardContext<P extends RouteParams = Params> = Omit<LoadContext<P>, 'status' | 'cache'>

/**
 * A folder's `guard` (#848): return a `Response` (such as `redirect()` or `error(403)`) to answer instead of the page,
 * or nothing to go on.
 * @example
 * ```ts
 * // src/pages/admin/+guard.ts
 * import { error, redirect, type Guard } from 'clarusjs/server'
 * export const guard: Guard = ({ locals, url }) => {
 *   if (!locals.user) return redirect('/sign-in?next=' + encodeURIComponent(url.pathname))
 *   if (!isAdmin(locals.user)) return error(403)
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/auth#guarding-a-folder
 */
export type Guard = (context: GuardContext) => Response | void | Promise<Response | void>
type GuardModule = { guard?: Guard }

/**
 * What a folder's `+around.ts` gets (#2127): the request as its guards had it, after they allowed it.
 * @stability stable
 * @see https://clarusjs.com/reference/server#around
 */
export type AroundContext<P extends RouteParams = Params> = GuardContext<P>
/**
 * A folder's `+around.ts` export (#2127): runs around what every route under the folder answers (pages, their `POST`
 * and data, endpoints), after its guards allowed the request, outer folders first. `next()` gives the answer of what's
 * inside; return it, changed or not, or a Response of your own without calling `next()`.
 * @example
 * ```ts
 * // src/pages/account/+around.ts
 * import type { AroundContext } from 'clarusjs/server'
 * export async function around(context: AroundContext, next: () => Promise<Response>) {
 *   const response = await next()
 *   response.headers.set('cache-control', 'private, no-store')
 *   return response
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#around
 */
export type Around = (context: AroundContext, next: () => Promise<Response>) => Response | Promise<Response>
type AroundModule = { around?: Around }

const GUARD_EXTENSIONS = ['ts', 'js', 'mts', 'mjs']
/**
 * @internal The folders over a route file, outer first, from the root ('src/pages', 'src/pages/admin'); x.tscl counts as
 * inside x/. Chosen by URL (#1620): every route folder whose prefix covers the route gives its folder at each depth, so
 * src/pages/admin/+guard.ts guards /admin/* whichever folder serves it. A route group's folders (#847·3) are in the
 * chain too, though not in the URL: the file's own folders below a (name) one, each after the URL's at its depth, so
 * (app)/+guard.ts guards what's in (app) and admin/+guard.ts still guards (app)/admin/users.tscl.
 */
export function folderChain(file: string, folders: Folder[] = PAGES): readonly string[] {
  // #2150: a file's chain, computed once per folder table (a request asks for its route's on every answer)
  const known = CHAINS.get(folders) ?? CHAINS.set(folders, new Map()).get(folders)!
  let chain = known.get(file)
  if (!chain) known.set(file, (chain = Object.freeze(chainOf(file, folders))))
  return chain
}
const CHAINS = new WeakMap<Folder[], Map<string, readonly string[]>>()
function chainOf(file: string, folders: Folder[]): string[] {
  const at = file.startsWith('/') ? file : `/${file}`
  const segs = routeFromFile(at, folders).split('/').filter(Boolean)
  const out: [number, string][] = []
  for (let depth = 0; depth <= segs.length; depth++) for (const folder of folders) {
    const prefix = folder.prefix.split('/').filter(Boolean)
    if (prefix.length > depth || prefix.some((p, i) => p !== segs[i])) continue
    out.push([depth, [folder.dir, ...segs.slice(prefix.length, depth)].join('/')])
  }
  const found = folderOf(at, folders)
  if (found) {
    const rest = filePath(`/${found.dir}/${found.rest}`, [{ ...found, prefix: '' }]).split('/').filter(Boolean)
    let depth = found.prefix.split('/').filter(Boolean).length, grouped = false
    for (let k = 0; k < rest.length; k++) {
      if (/^\([^/()]+\)$/.test(rest[k]!)) grouped = true
      else depth++
      if (grouped) out.push([depth, [found.dir, ...rest.slice(0, k + 1)].join('/')])
    }
  }
  return [...new Set(out.sort((a, b) => a[0] - b[0]).map(([, dir]) => dir))]
}
const GUARD_FILES = new WeakMap<Folder[], Map<string, readonly (readonly string[])[]>>()
/** @internal The +guard files over a page file, outer first; x.tscl counts as inside x/. */
export function guardFiles(file: string, folders: Folder[] = PAGES, kind = 'guard'): readonly (readonly string[])[] {
  const known = GUARD_FILES.get(folders) ?? GUARD_FILES.set(folders, new Map()).get(folders)!
  const id = `${kind}\0${file}`
  let names = known.get(id)
  if (!names) known.set(id, (names = Object.freeze(folderChain(file, folders).map((dir) => Object.freeze(GUARD_EXTENSIONS.map((ext) => `${dir}/+${kind}.${ext}`))))))
  return names
}

/**
 * The options a folder's `+config.ts` sets for every endpoint below it (#1621): `export const config: EndpointConfig =
 * { bodyLimit: 50_000_000 }`. An endpoint's own (`defineHandler()`'s `bodyLimit`, its file's `config`) wins; then the
 * nearest folder's, outer folders', the folder's entry in `api.dirs`, and the site's (`api.bodyLimit`, `BODY_LIMIT`).
 * @example
 * ```ts
 * // src/pages/api/uploads/+config.ts
 * import type { EndpointConfig } from 'clarusjs/server'
 * export const config: EndpointConfig = { bodyLimit: 50_000_000 }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#folder-config
 */
export type EndpointConfig = {
  /** The most a request body may hold, in bytes; above the site's limit if need be. */
  bodyLimit?: number
}

/**
 * `handle()` in src/server.ts: runs once per request before any page loads, to resolve the session into `locals`.
 * Returning a Response (such as `redirect('/login')`) answers the request instead. `resolve()` gives the answer the
 * request would get (the page, endpoint or error page), once: return it, with headers added, to change the answer.
 * Only that Response itself keeps the answer's caching; any other (a copy too) is `private, no-store` unless it sets
 * Cache-Control.
 * @example
 * ```ts
 * // src/server.ts
 * import type { Handle } from 'clarusjs/server'
 * export const handle: Handle = async ({ cookies, locals, resolve }) => {
 *   const id = cookies.get('session')
 *   if (id) locals.user = await sessions.get(id)
 *   const response = await resolve()
 *   response.headers.set('x-frame-options', 'DENY')
 *   return response
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#handle
 */
export type Handle = (context: { request: Request; cookies: Cookies; locals: Locals; resolve(): Promise<Response> }) => void | Response | Promise<void | Response>

/**
 * `handleError()` in src/server.ts: hears every unexpected server error (a `load()`, render, guard, endpoint or
 * `handle()` that throws), with the request and its locals, to report it (Sentry, a log service). It can't change
 * the answer: the visitor gets the 500 page, with nothing of the error in it. It is awaited; if it throws, that is
 * logged and the answer is the same. Runs in development too, before the dev server shows the error.
 * @example
 * ```ts
 * // src/server.ts
 * import type { HandleError } from 'clarusjs/server'
 * export const handleError: HandleError = ({ error, request, locals }) => {
 *   Sentry.captureException(error, { extra: { url: request.url, user: locals.user?.id } })
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#handleerror
 */
export type HandleError = (context: { error: unknown; request: Request; locals: Locals }) => void | Promise<void>

/**
 * `handleTrace()` in src/server.ts: hears each request once it is answered, with its status, its time and every step
 * that ran (`handle`, each `guard`, `csrf` when a write from another site was refused, `load`, the `endpoint`, the
 * `render`), each with its file and time in ms, in the
 * order they finished, and the unexpected error if there was one. Forward it to your logs or OpenTelemetry; it can't
 * change the answer, and it isn't awaited (the response doesn't wait for it). An error it throws is logged. With
 * none, nothing is timed. It adds no `Server-Timing` header: that is a `vite dev` feature, since file names show the
 * project's layout.
 * @example
 * ```ts
 * // src/server.ts
 * import type { HandleTrace } from 'clarusjs/server'
 * export const handleTrace: HandleTrace = ({ request, status, ms, steps }) => {
 *   if (ms > 500) console.warn(`slow ${request.method} ${new URL(request.url).pathname} ${status} ${ms}ms`, steps)
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#handletrace
 */
export type HandleTrace = (trace: { request: Request; status: number; ms: number; steps: { step: 'handle' | 'guard' | 'around' | 'csrf' | 'load' | 'endpoint' | 'render'; file: string; ms: number }[]; error?: unknown }) => void | Promise<void>

/**
 * An endpoint's handler (`export function GET(…)` in src/pages/api/items.ts): the request, its route params, cookies
 * and locals; returns the Response.
 * @example
 * ```ts
 * // src/pages/api/items.ts
 * import type { RequestHandler } from 'clarusjs/server'
 * export const GET: RequestHandler = ({ locals }) => Response.json(listItemsFor(locals.user))
 * export const POST: RequestHandler = async ({ request }) => Response.json(await save(await request.json()), { status: 201 })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#endpoints
 */
export type RequestHandler<P extends RouteParams = Params> = (context: Omit<LoadContext<P>, 'status' | 'cache'>) => Response | Promise<Response>

/** An endpoint module: one handler per HTTP method it answers. @internal */
export type EndpointModule = Partial<Record<'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS', RequestHandler>> & {
  /** Answers every method the module doesn't export, instead of 405 (HEAD goes to GET first). */
  fallback?: RequestHandler
  /** false: this endpoint takes writes from other sites (a webhook); the cross-site check is skipped (#896). */
  csrf?: false
}
export { defineHandler, endpointSchemas, fail } from './endpoint.ts'
export { eventStream, type EventStream, type ServerEvent } from './event-stream.ts'
export { waitUntil } from './wait-until.ts'
import { endpointSchemas, FAILED, problem, type Posted, type RouteParams } from './endpoint.ts'
import { bodyLimit, SITE_LIMIT } from './body-limit.ts'
import { folderOf, PAGES, TEST_FILE, type Folder } from './folders.ts'
import { contractOf, envTable, parseEnv } from '../env.ts'
import { app, outsideRequest, providers, useLocals, withLocals, type App, type Providers, type RequestMakers, type ServerMakers } from './provide.ts'

export { app, useLocals, type App, type RequestMakers, type ServerMakers }
export type { Endpoint, EndpointContext, EndpointSchemas, FileHandlers, FilePart, InferInput, InferOutput, Posted, RouteParams, StandardSchemaV1 } from './endpoint.ts'

type Route = { path: string; file: string; keys: string[]; regex: RegExp; rest: number; load: () => Promise<PageModule> }

/** A whole path segment that is a parameter: [id], [$id]. Anything else, like v[2], is literal text. */
const PARAM = /^\[([A-Za-z_$][\w$]*)\]$/
/** A catch-all segment (#1347): [...rest] (group 1: one or more segments) or [[...rest]] (group 2: zero or more). */
const REST = /^\[(?:\.\.\.([A-Za-z_$][\w$]*)|\[\.\.\.([A-Za-z_$][\w$]*)\])\]$/
/**
 * A literal segment as a RegExp source matching it as a pathname has it (#1938): a character the URL parser
 * percent-encodes in a path (non-ASCII, space, `"#<>?^\`{}`, controls) as itself or encoded (its UTF-8 bytes, hex in either
 * case), as a browser sends `café` and `a b`. Every other character only as itself: an escape the parser leaves alone
 * (`%40` for `@`) is another path to a proxy or a host rule matching the path as sent, so it names no page.
 */
const literal = (seg: string): string => [...seg].map((c) => {
  if (c.charCodeAt(0) < 128 && !/[\0-\x20"#<>?^`{}\x7f]/.test(c)) return c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
  const hex = [...new TextEncoder().encode(c)].map((b) => '%' + [...b.toString(16).padStart(2, '0')].map((d) => (/\d/.test(d) ? d : `[${d}${d.toUpperCase()}]`)).join('')).join('')
  return `(?:${c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}|${hex})`
}).join('')
/** One or more non-empty segments: what a catch-all takes. */
const SEGMENTS = '[^/]+(?:/[^/]+)*'

/**
 * '/users/[id]' → keys ['id'] and a RegExp that captures each segment; a last [...rest] captures the rest of the path,
 * [[...rest]] that or nothing. `rest`: 0 without a catch-all, 1 for [...rest], 2 for [[...rest]].
 */
function compile(path: string, file?: string): { keys: string[]; regex: RegExp; rest: number } {
  const problem = routeError(path)
  if (problem && file) throw new Error(`clarusjs: ${file.replace(/^\//, '')}: ${problem}`)
  const keys: string[] = []
  let rest = 0
  let source = ''
  for (const seg of path.split('/').slice(1)) {
    const param = segmentParam(seg)
    if (!param) source += `/${literal(seg)}`
    else {
      keys.push(param.key)
      rest = param.rest
      source += [`/([^/]+)`, `/(${SEGMENTS})`, `(?:/(${SEGMENTS}))?`][param.rest]
    }
  }
  // '/[[...all]]' also matches '/' itself
  return { keys, rest, regex: new RegExp(`^${source.startsWith('/') ? source : `/?${source}`}$`) }
}

/** @internal A path segment's parameter: its name and kind (0: [id], 1: [...rest], 2: [[...rest]]); undefined for literal text. */
export function segmentParam(seg: string): { key: string; rest: number } | undefined {
  const r = REST.exec(seg)
  if (r) return { key: (r[1] ?? r[2])!, rest: r[1] ? 1 : 2 }
  const m = PARAM.exec(seg)
  return m ? { key: m[1]!, rest: 0 } : undefined
}

/** @internal Why a route (as its file names it) can't be one: a catch-all that isn't its last segment, a param named twice. */
export function routeError(route: string): string | undefined {
  const segments = route.split('/')
  const at = segments.findIndex((seg) => REST.test(seg))
  if (at !== -1 && at < segments.length - 1) return `${segments[at]} must be the last segment of ${route} (a catch-all takes the rest of the path)`
  // A param named twice keeps only its last value (#2026)
  const keys = segments.flatMap((seg) => segmentParam(seg)?.key ?? [])
  const twice = keys.find((k, i) => keys.indexOf(k) !== i)
  if (twice) return `${route} names the param ${twice} twice: only the last value would be kept; rename one`
  return undefined
}

/** @internal A route (as its file names it: '/docs/[...slug]') as the RegExp of the paths it answers. */
export const routeRegex = (route: string): RegExp => compile(route).regex

/**
 * Route order: routes without a catch-all first, fewer params first, then more segments (/users/new beats /users/[id]);
 * then catch-alls, more segments before it first, [...rest] before [[...rest]].
 */
function byOrder(a: { path: string; keys: string[]; rest: number }, b: { path: string; keys: string[]; rest: number }): number {
  const depth = (r: { path: string }) => r.path.split('/').length
  return Math.sign(a.rest) - Math.sign(b.rest) || (a.rest ? depth(b) - depth(a) || a.rest - b.rest : 0) || a.keys.length - b.keys.length || depth(b) - depth(a)
}

/** @internal The server's matching order for two routes as their files name them: for anything listing routes as the server picks them (the build manifest). */
export const routeOrder = (a: string, b: string): number => byOrder({ path: a, ...compile(a) }, { path: b, ...compile(b) })

/** '/src/pages/index.tscl' → '/', '/src/pages/blog/index.tscl' → '/blog', '/src/pages/about.md' → '/about' (any page source) */
/**
 * A redirect for a server page's `load()` to return: `return redirect('/login')`. 302 by default; 301 or 308 for
 * a page that moved for good, 303 after a form, 307 to keep the method.
 * @example
 * ```ts
 * // src/pages/account.load.ts (a server route)
 * export async function load({ request }: { request: Request }) {
 *   const user = await userFrom(request)
 *   if (!user) return redirect('/login')
 *   return { user }
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#redirect
 */
export function redirect(to: string, status: 301 | 302 | 303 | 307 | 308 = 302): Response {
  return new Response(null, { status, headers: { location: to } })
}

/** Marks error()'s Responses, across copies of this module (a registered symbol). */
const ERROR = Symbol.for('clarusjs.error')
/**
 * On a request's platform (@internal): answer with the site's 404 page, matching no route or endpoint. For a host's
 * fallback when nothing else answered and the 404 page is rendered per request (clarusjs serve, vite preview): a path
 * under a static route's pattern must not run that route's entries() or load() at request time (#1821 review).
 */
const NOT_FOUND = Symbol.for('clarusjs.not-found')
const REASONS: Record<number, string> = { 400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 409: 'Conflict', 410: 'Gone', 422: 'Unprocessable Content', 429: 'Too Many Requests', 451: 'Unavailable For Legal Reasons', 500: 'Internal Server Error', 502: 'Bad Gateway', 503: 'Service Unavailable' }
/** The status error() gave a Response, if it did. */
const errorStatus = (r: Response): number | undefined => (r as { [ERROR]?: number })[ERROR]

/**
 * An answer at an error status (400 to 599) for a guard, `handle()` or a server page's `load()` to return:
 * `return error(403)`. A page asked for gets the site's page for that status, `src/pages/<status>.tscl`, rendered for
 * this visitor (with the locals and cookies handle() and the guards had), at that status; without one, or for data,
 * a fragment or an endpoint, plain text such as `Forbidden`.
 * @example
 * ```ts
 * // src/pages/admin/+guard.ts
 * import { error, redirect, type Guard } from 'clarusjs/server'
 * export const guard: Guard = ({ locals }) => {
 *   if (!locals.user) return redirect('/sign-in')
 *   if (!isAdmin(locals.user)) return error(403)
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/server#error
 */
export function error(status: number): Response {
  if (!Number.isInteger(status) || status < 400 || status > 599) throw new RangeError(`error(${status}): the status must be a whole number from 400 to 599`)
  const response = new Response(REASONS[status] ?? `Error ${status}`, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  return Object.defineProperty(response, ERROR, { value: status })
}

// A loader's source without its comments, so "cookies" in one isn't a read (#854·7). A // after a : is a URL's (https://),
// not a comment. ponytail: still a text match: cookies read through a helper the loader calls aren't seen; the upgrade is
// recording the read when a server route runs (dev), as static routes already do.
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

/** @internal clarusjs's own build and server code call this; apps don't. */
export function isPageFile(file: string): boolean {
  // +layout.tscl (#456) and other + files are never routes, nor are private _ files (#1649). The file name only: a _
  // folder above the project hides nothing.
  // Nor is a test next to its page (#2184).
  return !/\/[+_][^/]*$/.test(file) && !TEST_FILE.test(file)
}

/** @internal clarusjs's own build and server code call this; apps don't. */
export function routeFromFile(file: string, folders: Folder[] = PAGES): string {
  // A (name) folder is a route group (#847·3, since 0.38): it organises pages, their layouts and guards, and leaves the
  // URL. Only the URL: what scopes by folder (guards, +config.ts, layouts) walks filePath, groups kept.
  // Folders only (#1791 review): a file named (report).tscl is a page at /(report).
  return filePath(file, folders, true)
}

/** A route file's path under its folder's prefix, as routeFromFile but with its (name) folders kept (unless `url`). */
function filePath(file: string, folders: Folder[], url = false): string {
  const found = folderOf(file, folders)
  let path = found ? `/${found.rest}` : file
  if (url) path = path.replace(/\/\([^/()]+\)(?=\/)/g, '')
  path = path.replace(/\.[^./]+$/, '').replace(/\/index$/, '')
  return ((found?.prefix ?? '') + path) || '/'
}

/** @internal clarusjs's own build and server code call this; apps don't. */
export function createHandler(
  pages: Record<string, () => Promise<PageModule>>,
  options: {
    loaderUrl?: string
    data?: Record<string, () => Promise<DataModule>>
    /** Folder guards (#457): each src/pages folder's +guard.ts → its module. */
    guards?: Record<string, () => Promise<GuardModule>>
    /** Folder around hooks (#2127): each folder's +around.ts → its module. */
    arounds?: Record<string, () => Promise<AroundModule>>
    modes?: ModeTable
    /** Client routes (as their files name them) → URL of the page's browser render module. */
    client?: Record<string, string>
    routerUrl?: string
    /** Vite's base ('/' or '/docs/'): client routes are listed at their browser paths, under it. */
    base?: string
    /** Fragment navigation: every static and server page also answers at <path>/index.frag.html. */
    fragments?: boolean
    /** The api.bodyLimit option (#1619). */
    bodyLimit?: number
    /** URL of the fragment navigation script (with fragments on, every static and server page loads it). */
    navUrl?: string
    /** Each island chunk's URL → the URLs it imports, from the client build (#906): a fragment lists them as modulepreload links. */
    preloads?: Record<string, string[]>
    /** The build's id (a hash of the client entries' URLs), written into pages and fragments with fragments on (#923). */
    build?: string
    /** URL of the stylesheet with every component's <style>, linked from every page. */
    stylesUrl?: string
    /**
     * The component stylesheets among `css`'s (#824: in a build, one per set of components a page uses): marked
     * data-cl-c and linked after a page's other sheets, so the fragment navigator can tell them from a layout's own.
     */
    componentCss?: string[]
    /** Stylesheets each page imports (directly or through its components), by route as its file names it. */
    css?: Record<string, string[]>
    /** Title template, site-wide head tags and a transform (see head.ts). */
    head?: HeadOptions
    /** The site's public address: canonical URLs and social cards (see head.ts). */
    site?: SiteOptions
    /** Origins besides the site's that may write to its endpoints (another app of yours): exact origins (#896). */
    csrf?: { trustedOrigins?: string[] }
    /** Development: a failing page throws its error (the dev server shows it with its stack) instead of answering 500. */
    dev?: boolean
    /** src/server.ts: its `handle()` runs once per request, before any page loads. */
    hooks?: { handle?: Handle; handleError?: HandleError; handleTrace?: HandleTrace }
    /** Component loaders (#97): each route's (as its file names it) loader files, by Vite path ('/src/x.load.ts'). */
    componentLoaders?: Record<string, string[]>
    /** The component loader modules, by Vite path. */
    componentData?: Record<string, () => Promise<DataModule>>
    /** Endpoints: .ts files under src/pages (not .load.ts) exporting GET, POST, … handlers. */
    endpoints?: Record<string, () => Promise<EndpointModule>>
    /** Endpoint files the build found to export no method (helper modules): not server routes (#1595). @internal */
    helpers?: string[]
    /** Endpoint files that `export const prerender = true` (#872): the build writes their GET; not server routes. @internal */
    prerendered?: string[]
    /** The route folders (#1620): each file's route (a folder's prefix), its guards, and its folder's options. */
    folders?: Folder[]
    /** Each folder's +config.ts module (#1621), loaded: options for the endpoints below it. */
    configs?: Record<string, { config?: unknown }>
    /** Development (#1655): given each request's steps and time, returns its response (server/trace.ts). @internal */
    trace?: (request: Request, response: Response, steps: TraceStep[], ms: number) => Response
    /** Values plugins provide (ctx.provide), each plugin's makers in setup order. @internal */
    providers?: Providers
    /** Env contract modules (owner, module, its exports): checked now, the parsed values to the makers. @internal */
    env?: [owner: string, module: string, exports: { default?: unknown; env?: unknown }][]
  } = {},
): { fetch(request: Request, platform?: Platform): Promise<Response>; routes: string[]; serverRoutes: string[]; base: string; site?: string; bodyLimit: number; routeBodyLimit(url: string, method: string): Promise<number | undefined>; paths(): Promise<string[]>; prerendered: string[]; hasLoader(route: string): Promise<boolean>; readsCookies(route: string): Promise<boolean>; isServerPath(pathname: string): boolean } {
  // The views registered just before (the server entry imports them first): this server's, in its requests (#2224)
  const viewsId = (globalThis as { __clViewsLast?: string }).__clViewsLast
  // Each trusted origin is an exact origin: a host alone, a path or a wildcard would never match, silently (#896).
  for (const t of options.csrf?.trustedOrigins ?? []) {
    let origin: string | undefined
    try { origin = new URL(t).origin } catch {}
    if (!origin || origin === 'null' || origin !== t.replace(/\/$/, '')) throw new Error(`clarusjs: csrf.trustedOrigins: '${t}' isn't an origin (scheme, host and port, like 'https://app.example.com')`)
  }
  pages = detached(pages)!
  const folders = options.folders ?? PAGES
  // The env contracts, checked as the server starts (hosts set secrets at run time): wrong, it doesn't start. In dev the
  // plugin has warned already; the makers get what parses.
  let parsed: Record<string, unknown> = {}
  if (options.env?.length) {
    const table = envTable(options.env.map(([owner, module, exports]) => [owner, contractOf(owner, module, exports)]))
    try { parsed = parseEnv(table.server, table.owners.server, globalThis.process?.env ?? {}) } catch (e) { if (!options.dev) throw e; parsed = (e as { values?: Record<string, unknown> }).values ?? {} }
  }
  const provide = providers(options.providers, options.dev ? 'development' : 'production', parsed)
  // Each folder's +config.ts (#1621), checked now: a bad value stops the server (and the build), naming the file.
  const folderLimits = new Map<string, number>()
  for (const [path, mod] of Object.entries(options.configs ?? {})) {
    const file = path.replace(/^\//, '')
    const config = mod?.config
    if (config === null || typeof config !== 'object') throw new Error(`clarusjs: ${file}: it exports no config object (export const config = { bodyLimit: … })`)
    for (const key of Object.keys(config)) if (key !== 'bodyLimit') throw new Error(`clarusjs: ${file}: config.${key} is not an option (bodyLimit is)`)
    const value = (config as EndpointConfig).bodyLimit
    if (value === undefined) continue
    const limit = limitOf(value)
    if (limit === undefined) throw new Error(`clarusjs: ${file}: config.bodyLimit: a whole number of bytes above 0, not ${typeof value === 'string' ? JSON.stringify(value) : String(value)}`)
    folderLimits.set(file.replace(/\/\+config\.[cm]?[jt]s$/, ''), limit)
  }
  /** An endpoint file's folder limit: the nearest +config.ts's, else its route folder's (api.dirs). */
  const folderLimit = (file: string): number | undefined => {
    for (const dir of [...folderChain(file, folders)].reverse()) if (folderLimits.has(dir)) return folderLimits.get(dir)
    return folderOf(file, folders)?.bodyLimit
  }
  options = { ...options, data: detached(options.data), guards: detached(options.guards), arounds: detached(options.arounds), componentData: detached(options.componentData), endpoints: detached(options.endpoints) }
  // Static routes first, then dynamic ones with more fixed segments first: /users/new beats /users/[id] (byOrder).
  const routes: Route[] = Object.entries(pages)
    .filter(([file]) => isPageFile(file))
    .map(([file, load]) => ({ path: routeFromFile(file, folders), file: file.replace(/^\//, ''), load, ...compile(routeFromFile(file, folders), file) }))
    .sort(byOrder)
  // Endpoints (src/pages/api/items.ts → /api/items), matched after pages; most fixed segments first, as for pages.
  const endpointRoutes = Object.entries(options.endpoints ?? {})
    .filter(([file]) => isPageFile(file)) // +guard.ts is a guard, not an endpoint
    .map(([file, load]) => ({ path: routeFromFile(file, folders), file: file.replace(/^\//, ''), load, ...compile(routeFromFile(file, folders), file) }))
    .sort(byOrder)
  // A param's value, decoded; one holding an escaped slash, backslash or NUL names no route (#896·9): decoded it would
  // read as other segments. Throws, as a malformed escape does.
  const param = (raw: string) => {
    if (/%(?:2f|5c|00)/i.test(raw)) throw new URIError(raw)
    return decodeURIComponent(raw)
  }
  // a page on the same path answers it (pages win), so the endpoint isn't written over the page
  const built = (r: { file: string; path: string }) => (options.prerendered?.includes(`/${r.file}`) ?? false) && !routes.some((p) => p.path === r.path)
  const matchEndpoint = (pathname: string) => {
    for (const route of endpointRoutes) {
      const m = route.regex.exec(pathname)
      if (!m) continue
      // A malformed %-escape in a param names no endpoint: a 404, as for pages, never a crash.
      try { return { route, params: Object.fromEntries(route.keys.map((k, i) => [k, param(m[i + 1] ?? '')])) } } catch { return undefined }
    }
    return undefined
  }
  const data = options.data ?? {}
  const guards = options.guards ?? {}
  const arounds = options.arounds ?? {}
  // The errors each request reported, by its store (or the request): once per request, not once per error object (#1999)
  const heard = new WeakMap<object, WeakSet<object>>()
  /** An unexpected error, to handleError() (src/server.ts) when there is one. Never throws: the answer is decided already. */
  async function report(error: unknown, request: Request, locals: Locals): Promise<void> {
    const failed = stores.getStore()
    if (failed?.has(TRACE) && !failed.has(FAILED_WITH)) failed.set(FAILED_WITH, error) // for handleTrace(): the first
    const hook = options.hooks?.handleError
    if (!hook) return
    // Once per error and request: in development one thrown under handle()'s resolve() comes up through handle() too;
    // two requests failing with one error object (a rejected shared promise) are each heard (#1999)
    if (error !== null && typeof error === 'object') {
      const key: object = failed ?? request
      const seen = heard.get(key) ?? new WeakSet<object>()
      heard.set(key, seen)
      if (seen.has(error)) return
      seen.add(error)
    }
    try {
      await hook({ error, request, locals })
    } catch (err) {
      console.error('[clarusjs] src/server.ts: handleError() failed', err)
    }
  }
  /**
   * The +guard.ts of each folder above a route's file (#457), outer first: the first Response is the answer. A route
   * built once (not 'server') can't read cookies or headers in its guards, as in load(). Throws naming the guard.
   */
  async function guarded(file: string, once: boolean, context: GuardContext): Promise<Response | undefined> {
    const route = routeFromFile(`/${file.replace(/^\//, '')}`, folders)
    for (const names of guardFiles(file, folders)) {
      if (context.request.signal.aborted) return gone() // the client gone (#868): no next guard
      const key = names.map((name) => `/${name}`).find((name) => guards[name])
      if (!key) continue
      if (once) throw new Error(`${key.slice(1)}: a guard runs per request, on 'server' routes and on a 'client' route's data; ${route} is built once (a public file): make it 'server' or 'client', or move the guard into the folder it protects`)
      try {
        const mod = await guards[key]!()
        if (context.request.signal.aborted) return gone()
        if (typeof mod.guard !== 'function') throw new Error('it exports no function named guard')
        // thrown or returned, a Response is the answer (#1939)
        const answer: unknown = await answered(() => timed('guard', key.slice(1), () => mod.guard!({ ...context, url: context.url })))
        if (answer instanceof Response) return answer
        if (answer !== undefined) throw new Error(`it returned ${JSON.stringify(answer) ?? typeof answer}: return a Response to answer, or nothing to go on`)
      } catch (err) {
        throw new Error(`${key.slice(1)}: guard() failed: ${(err as Error)?.message ?? err}`, { cause: err })
      }
    }
    return undefined
  }
  /**
   * The +around.ts of each folder above a route's file (#2127), outer first, around `inner` (what the route answers).
   * Undefined when none is there. Like a guard, one runs per request: over a route built once it's an error.
   */
  const hooked = (file: string) => guardFiles(file, folders, 'around').some((names) => names.some((name) => arounds[`/${name}`]))
  async function arounded(file: string, once: boolean, context: GuardContext, inner: () => Promise<Response>): Promise<Response | undefined> {
    const keys = guardFiles(file, folders, 'around').map((names) => names.map((name) => `/${name}`).find((name) => arounds[name])).filter((k): k is string => !!k)
    if (!keys.length) return undefined
    const route = routeFromFile(`/${file.replace(/^\//, '')}`, folders)
    if (once) throw new Error(`${keys[0]!.slice(1)}: an around hook runs per request, on 'server' routes and on a 'client' route's data; ${route} is built once (a public file): make it 'server' or 'client', or move the hook into the folder it wraps`)
    const step = async (i: number): Promise<Response> => {
      if (i === keys.length) return inner()
      const key = keys[i]!
      let answer: unknown
      let inside: Promise<Response> | undefined // next() called twice gives the one answer
      let given: Response | undefined // that answer, once it came: never waited for here (a hook may time it out)
      // The inner answer a hook doesn't send (it threw, or sent its own) is cancelled, as handle()'s is (#2001): an
      // event stream behind it stops. Unless something reads it (locked: a stream of the hook's that wraps it).
      const drop = () => void inside?.then((r) => { if (r.body && !r.body.locked) r.body.cancel().catch(() => {}) }, () => {})
      try {
        const mod = await arounds[key]!()
        if (typeof mod.around !== 'function') throw new Error('it exports no function named around')
        // thrown or returned, a Response is the answer, as in a guard (#2222)
        answer = await answered(() => timed('around', key.slice(1), () => mod.around!({ ...context, url: context.url }, () => {
          if (!inside) {
            inside = step(i + 1).then((r) => (given = r))
            inside.catch(() => {}) // a hook that doesn't wait for it: its failure isn't an unhandled rejection
          }
          return inside
        })))
      } catch (err) {
        drop()
        if ((err as Error)?.message?.startsWith(`${key.slice(1)}: `) || failures.has(err as never)) throw err
        throw new Error(`${key.slice(1)}: around() failed: ${(err as Error)?.message ?? err}`, { cause: err })
      }
      if (!(answer instanceof Response)) {
        drop()
        throw new Error(`${key.slice(1)}: around() returned ${JSON.stringify(answer) ?? typeof answer}: return the Response next() gives, or one of your own`)
      }
      if (!inside || answer === given) return answer
      if (!answer.body) return drop(), answer
      if (answer.body === given?.body) return answer
      // The hook's own body may read the inner one late (a stream whose pull() takes it): dropped once it's sent
      const reader = answer.body.getReader()
      const body = new ReadableStream<Uint8Array>({
        async pull(c) { const { done, value } = await reader.read().catch((err) => (drop(), Promise.reject(err))); if (done) c.close(), drop(); else c.enqueue(value) }, // an error drops it too
        cancel(why) { drop(); return reader.cancel(why) },
      })
      return new Response(body, { status: answer.status, statusText: answer.statusText, headers: answer.headers })
    }
    return step(0)
  }
  const modes = options.modes ?? {}
  /**
   * A client route under a +guard (#1545) or a +around.ts (#2127): its markup stays public files, its __data.json is
   * answered per request.
   */
  const guardedData = (route: Route) => modeFor(route.path, modes) === 'client' && (['guard', 'around'] as const).some((kind) =>
    guardFiles(route.file, folders, kind).some((names) => names.some((name) => (kind === 'guard' ? guards : arounds)[`/${name}`])))
  const loaderUrl = options.loaderUrl ?? '/cl-loader.js'
  // A fragment from another deploy than the page's is refused by the navigator, which then loads the page (#923).
  const buildMeta = options.build && options.fragments ? `<meta name="cl-build" content="${escape(options.build)}">` : ''
  // #906: what the fragment's islands that attach at once import, so the navigator loads it with them (navigate.ts
  // preload()) rather than one level per round trip. Its page needs none: the browser reads the imports as it parses.
  // Their src as the island imports it: the server wrote it escaped (#1879 review: a base with an &)
  const attachNow = (visible: string) => [...visible.matchAll(/<cl-island\b([^>]*)>/g)].filter((m) => !/\sa="/.test(m[1]!)).map((m) => unescapeAttr(/\ssrc="([^"]+)"/.exec(m[1]!)?.[1] ?? ''))
  const preloadTags = (urls: string[]) => [...new Set(urls)].map((d) => `<link rel="modulepreload" href="${escape(d)}">`).join('')
  const preloadLinks = (visible: string) => {
    const srcs = attachNow(visible)
    return preloadTags(srcs.flatMap((src) => options.preloads?.[src] ?? []).filter((d) => !srcs.includes(d)))
  }
  // #834 P2: a full page's too, with the islands' own chunks and the loader: the loader finds islands at run time
  // (import() of a URL in the HTML), so the browser can't see them as it parses, and each level would wait for the one
  // above (navigation script, loader, runtime, island, its imports). Listed, they download together. Islands that wait
  // (a="idle" and the others) aren't: they may never attach. `script`: the page's script, which its tag loads already.
  const pagePreloads = (visible: string, script: string | undefined, islands: boolean) => {
    if (!options.preloads || !script) return ''
    const roots = [...(islands ? [loaderUrl] : []), ...attachNow(visible)]
    return preloadTags([...roots, ...[script, ...roots].flatMap((u) => options.preloads?.[u] ?? [])].filter((u) => u !== script))
  }

  function match(pathname: string): { route: Route; params: Params } | null {
    for (const route of routes) {
      const m = route.regex.exec(pathname)
      if (!m) continue
      const params: Params = {}
      try {
        route.keys.forEach((key, i) => { params[key] = param(m[i + 1] ?? '') }) // '' for an empty [[...rest]]
      } catch {
        return null // a malformed %-escape names no page, nor an escaped slash (#896·9)
      }
      return { route, params }
    }
    return null
  }

  // A page's stylesheet links: what it imports, then the component styles (so components can build on the base).
  // The viewport of a document the handler writes (a page without its own, a client route's shell): the site's
  // head.tags one if it has one, so it isn't lost behind the default (a page's <cl-head> one still wins; a client
  // route's shell has this one, then its page's own: the router sets that one from page to page, or this one's).
  const siteViewport = options.head?.tags?.find(([tag, attrs]) => tag === 'meta' && attrs.name === 'viewport')
  const viewport = siteViewport ? renderTag(siteViewport) : '<meta name="viewport" content="width=device-width, initial-scale=1">'
  const components = new Set([...(options.componentCss ?? []), ...(options.stylesUrl ? [options.stylesUrl] : [])])
  // The component sheets last (a client shell's after every route's other sheets), marked data-cl-c
  const links = (urls: string[]) => {
    const all = [...new Set([...urls, ...(options.stylesUrl ? [options.stylesUrl] : [])])]
    return [...all.filter((u) => !components.has(u)), ...all.filter((u) => components.has(u))].map((u) => `<link rel="stylesheet" href="${u}"${components.has(u) ? ' data-cl-c' : ''}>`).join('')
  }
  const pageLinks = (route: Route) => links(options.css?.[route.path] ?? [])

  // A client page's load() from its shell, until its __data.json takes it (see below).
  const shellLoads = new Map<string, { p: Promise<unknown>; read?: boolean }>()
  // entries() per route, asked once: prerendering and requests see the same list. null when there is none.
  const entriesCache = new Map<Route, Promise<Params[] | null>>()
  function entriesOf(route: Route): Promise<Params[] | null> {
    if (!entriesCache.has(route)) {
      const file = `/${route.file.replace(/\.[^./]+$/, '.load.ts')}`
      const list = (async () => {
        const mod = data[file] ? await data[file]!() : undefined
        if (!mod?.entries) return null
        // Named by its file: a build that stops on it says where to look (#2017)
        let list: unknown
        try {
          list = await mod.entries()
        } catch (err) {
          throw new Error(`${file.slice(1)}: entries() threw: ${(err as Error)?.message ?? err}`, { cause: err })
        }
        if (!Array.isArray(list)) throw new Error(`${file.slice(1)}: entries() gave ${Object.prototype.toString.call(list).slice(8, -1).toLowerCase()}, not a list of params ([{ ${route.keys[0] ?? 'id'}: '…' }])`)
        return list as Params[]
      })()
      // A failed entries() isn't kept: the next request asks again. (A module that threw while evaluating throws again
      // when imported again: that one needs a restart.)
      list.catch(() => entriesCache.delete(route))
      entriesCache.set(route, list)
    }
    return entriesCache.get(route)!
  }
  // Without entries() a route isn't restricted here (the build reports it).
  async function listed(route: Route, params: Params): Promise<boolean> {
    const list = await entriesOf(route)
    return !list || list.some((entry) => route.keys.every((key) => entry[key] === params[key]))
  }

  // A server route's page, or a guarded client route's data (#1545), by the route the handler lists.
  const siteLimit = bodyLimit(undefined, options.bodyLimit)
  // What the host passed with each request (#1613), for the contexts made while answering it.
  const platforms = new WeakMap<Request, Platform>()
  // #872 P5: the context's fetch. A same-origin URL is answered by this handler in process, with the visitor's
  // cookies and Authorization; any other URL is the global fetch. Its Set-Cookie stays on the inner answer. It speaks
  // for the site (its Origin, so a write passes the cross-site check) only when the request it runs for came from the
  // site; otherwise the inner request carries that request's Origin, Referer and Sec-Fetch-Site, so another site's
  // request can't launder a write through it. A page built once fetches without the visitor's credentials, as the
  // build does. Ten requests deep, it stops: a loop (the depth follows a status page's request too, in sitePage).
  const depths = new WeakMap<Request, number>()
  const fetchers = new WeakMap<Request, typeof fetch>()
  const anonymous = new WeakMap<Request, typeof fetch>()
  const fromSite = (r: Request): boolean => {
    const mark = r.headers.get('sec-fetch-site')
    if (mark === 'same-origin' || mark === 'none') return true
    // credentials a browser sends by itself (Basic, Digest, Negotiate, NTLM), with no Origin or Referer: not the site's
    if (!r.headers.has('origin') && !r.headers.has('referer') && /^(basic|digest|negotiate|ntlm)\b/i.test(r.headers.get('authorization') ?? '')) return false
    // otherwise as a write is judged: with the visitor's cookies but nothing saying where it came from, not the site's
    return sameOrigin(r, options.site?.url, options.csrf?.trustedOrigins)
  }
  const fetchFor = (outer: Request, credentials = true): typeof fetch => {
    const cache = credentials ? fetchers : anonymous
    let own = cache.get(outer)
    if (own) return own
    // async: a URL that can't be a Request rejects, as fetch does. Redirects as fetch takes them (follow, manual,
    // error), twenty at most; another origin's location goes to the global fetch, with none of the visitor's credentials.
    const go = async (input: RequestInfo | URL, init: RequestInit | undefined, hops: number): Promise<Response> => {
      const inner = new Request(input instanceof Request ? input : new URL(input, outer.url), init)
      const origin = new URL(outer.url).origin
      if (new URL(inner.url).origin !== origin) return globalThis.fetch(inner)
      // the caller's signal, and the visitor's: one leaving stops the inner request too (#872·8)
      const signal = AbortSignal.any([inner.signal, outer.signal])
      signal.throwIfAborted()
      const depth = (depths.get(outer) ?? 0) + 1
      if (depth > 10) throw new Error(`fetch(${new URL(inner.url).pathname}): ten requests deep in this server's own fetches, a loop`)
      const headers = new Headers(inner.headers)
      if (credentials && inner.credentials !== 'omit') for (const name of ['cookie', 'authorization']) if (!headers.has(name) && outer.headers.has(name)) headers.set(name, outer.headers.get(name)!)
      if (fromSite(outer)) {
        if (!headers.has('origin')) headers.set('origin', origin)
        headers.delete('sec-fetch-site')
      } else {
        for (const name of ['origin', 'referer']) {
          const value = outer.headers.get(name)
          if (value === null) headers.delete(name)
          else headers.set(name, value)
        }
        // another site's, whatever the outer mark said (same-site, or none): a write passes only from a trusted origin
        headers.set('sec-fetch-site', 'cross-site')
      }
      // Routes are base-free: a path under the base (/docs/api/x, as templates write it) is stripped of it, as a server in
      // front strips it from a visitor's request (#1974)
      const at = new URL(inner.url), prefix = /^https?:\/\//i.test(options.base ?? '/') ? '' : (options.base ?? '/').replace(/\/$/, '')
      if (prefix && (at.pathname === prefix || at.pathname.startsWith(prefix + '/'))) at.pathname = at.pathname.slice(prefix.length) || '/'
      const request = new Request(at.href === inner.url ? inner : new Request(at, inner), { headers, signal })
      depths.set(request, depth)
      // the visitor's platform, but not an adapter's "only the 404 page" mark: the inner request is a request of its own
      const platform = platforms.get(outer) as (Platform & Record<symbol, unknown>) | undefined
      // an abort rejects at once, even if the endpoint goes on; an answer that comes after it is cancelled
      const response = await new Promise<Response>((done, fail) => {
        const stop = () => fail(signal.reason)
        // listening before the request is handled: its own handling (a hook) may abort it
        signal.addEventListener('abort', stop, { once: true })
        const answer = handler.fetch(request, platform?.[NOT_FOUND] ? Object.create(platform, { [NOT_FOUND]: { value: false } }) : platform)
        answer.then((r) => { signal.removeEventListener('abort', stop); if (signal.aborted) r.body?.cancel().catch(() => {}); done(r) }, (e) => { signal.removeEventListener('abort', stop); fail(e) })
      })
      const to = response.headers.get('location')
      if (!to || ![301, 302, 303, 307, 308].includes(response.status) || inner.redirect === 'manual') return response
      response.body?.cancel().catch(() => {})
      if (inner.redirect === 'error' || hops >= 20) throw new TypeError(`fetch(${new URL(inner.url).pathname}): ${inner.redirect === 'error' ? 'redirected' : 'too many redirects'}`)
      // 303, and 301 or 302 after a POST, go on as a GET; 307 and 308 keep the method, and so need no body
      const get = response.status === 303 ? inner.method !== 'HEAD' : response.status < 303 && inner.method === 'POST'
      // a body given whole (not a stream) is sent again, as fetch does; a stream can't be
      const body = get ? undefined : init?.body ?? undefined
      if (!get && inner.body && (!body || body instanceof ReadableStream)) throw new TypeError(`fetch(${new URL(inner.url).pathname}): a ${response.status} would send the body again`)
      const target = new URL(to, inner.url)
      if (target.protocol !== 'http:' && target.protocol !== 'https:') throw new TypeError(`fetch(${new URL(inner.url).pathname}): a redirect to ${target.protocol}`)
      const next = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      if (get) for (const name of ['content-type', 'content-length']) next.delete(name)
      // to another origin: none of the credentials written for this one
      if (target.origin !== origin) for (const name of ['authorization', 'proxy-authorization', 'cookie', 'host']) next.delete(name)
      return go(target, { method: get ? 'GET' : inner.method, headers: next, body, redirect: inner.redirect, credentials: inner.credentials, signal: inner.signal }, hops + 1)
    }
    own = (input, init) => go(input, init, 0)
    cache.set(outer, own)
    return own
  }
  const listedRoute = (path: string) => routes.find((r) => r.path === path || `${r.path.replace(/\/$/, '')}/${DATA}` === path)
  const loadersOf = async (path: string): Promise<NonNullable<DataModule['load']>[]> => {
    const route = listedRoute(path)
    if (!route) return []
    const own = `/${route.file.replace(/\.[^./]+$/, '.load.ts')}`
    const mods = await Promise.all([data[own]?.(), ...(options.componentLoaders?.[route.path] ?? []).map((file) => options.componentData?.[file]?.())])
    return mods.flatMap((mod) => (typeof mod?.load === 'function' ? [mod.load] : []))
  }
  const handler: ReturnType<typeof createHandler> = {
    routes: routes.map((r) => r.path).sort(),
    /** Vite's base: a server in front strips it from request paths before calling fetch() (routes are base-free). */
    base: options.base ?? '/',
    /** site.url: request URLs' origin on Node. */
    site: options.site?.url,
    /** The most a request body may hold: BODY_LIMIT, else api.bodyLimit, else 1 MB (#1619). */
    bodyLimit: siteLimit,
    /**
     * An endpoint's or a server page's POST's own body limit (#1609, #1818), which may be above the site's: defineHandler({ bodyLimit }), else the
     * module's exported `config.bodyLimit`; undefined when it has none (the server then uses the site's). Its module is
     * loaded for it, as answering the request loads it anyway. `url` is the one fetch() gets, its path read exactly as
     * fetch() reads it (still %-escaped), so the route found here is the one that reads the body.
     */
    async routeBodyLimit(url, method) {
      const pathname = new URL(url).pathname
      const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
      const page = match(trimmed)
      // A server page's own POST (#1818), from its .load.ts as fetch() calls it: the same limits as an endpoint's
      if (page) {
        const dataFile = `/${page.route.file.replace(/\.[^./]+$/, '.load.ts')}`
        if (method !== 'POST' || modeFor(page.route.path, modes) !== 'server' || !data[dataFile]) return undefined
        let mod: DataModule
        try { mod = await data[dataFile]!() } catch { return undefined } // fetch() reports the failure
        return typeof mod?.POST === 'function' ? limitOf(endpointSchemas(mod.POST)?.bodyLimit) ?? fileLimit(mod) ?? folderLimit(page.route.file) : undefined
      }
      const found = matchEndpoint(trimmed)
      if (!found) return undefined
      let mod: EndpointModule & { config?: { bodyLimit?: unknown } }
      try { mod = await found.route.load() } catch { return undefined } // fetch() reports the failure
      return limitOf(endpointSchemas(handlerFor(mod, method))?.bodyLimit) ?? fileLimit(mod) ?? folderLimit(found.route.file)
    },
    /** Routes rendered per request ('server' mode), as their files name them. */
    serverRoutes: [...routes.filter((r) => modeFor(r.path, modes) === 'server').map((r) => r.path), ...routes.filter(guardedData).map((r) => `${r.path.replace(/\/$/, '')}/${DATA}`), ...endpointRoutes.filter((r) => !options.helpers?.includes(`/${r.file}`) && !options.prerendered?.includes(`/${r.file}`)).map((r) => r.path)].sort(),
    /** The routes of prerendered endpoints (#872): the build writes each one's body at its path, as it is. */
    prerendered: endpointRoutes.filter(built).map((r) => r.path),
    /** Whether a URL path belongs to a server route (what a host must send to this handler instead of a file). */
    isServerPath(pathname) {
      const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)
      // <page>/index.frag.html belongs to that page when it exists; otherwise it is an ordinary path.
      const owner = options.fragments && pathname.endsWith(`/${FRAG}`) ? match(trim(pathname.slice(0, -FRAG.length - 1) || '/')) : null
      const found = owner ?? match(trim(pathname))
      const data = pathname.endsWith(`/${DATA}`) ? match(trim(pathname.slice(0, -DATA.length - 1) || '/')) : null
      if (data && guardedData(data.route)) return true
      const endpoint = found ? undefined : matchEndpoint(trim(pathname))
      return Boolean(found ? modeFor(found.route.path, modes) === 'server' : endpoint && !built(endpoint.route))
    },
    /** Whether a route (as its file names it) has a load(). */
    /** Whether a route's load() mentions cookies (its source text): for clarusjs explain. */
    // The route's loaders (#854·6): its page's own load(), and its layouts' and components' (#97, #472), which run around
    // its render as much as the page's does.
    async readsCookies(route) {
      return (await loadersOf(route)).some((load) => /\bcookies\b/.test(withoutComments(String(load))))
    },
    async hasLoader(path) {
      return (await loadersOf(path)).length > 0
    },
    /** Every concrete path to prerender: static routes as they are, dynamic ones from their entries(). */
    async paths() {
      const out: string[] = []
      const seen = new Set<string>()
      for (const route of routes) {
        const mode = modeFor(route.path, modes)
        if (mode === 'server') continue
        const add = (path: string) => {
          // A page entries() lists twice is built (and in the sitemap) once (#2015)
          if (seen.has(path)) return
          seen.add(path)
          out.push(path)
          // A client page's data, fetched by the router: written next to its shell.
          if (mode === 'client') { if (!guardedData(route)) out.push(path === '/' ? `/${DATA}` : `${path}/${DATA}`) }
          // A static page's fragment, for fragment navigation.
          else if (options.fragments) out.push(path === '/' ? `/${FRAG}` : `${path}/${FRAG}`)
        }
        if (!route.keys.length) { add(route.path); continue }
        const dataFile = route.file.replace(/\.[^./]+$/, '.load.ts')
        const list = await entriesOf(route)
        if (!list) throw new Error(`${route.path} is a dynamic route: export entries() from ${dataFile} to list the pages to prerender`)
        for (const params of list) {
          add(route.path.split('/').map((seg) => {
            const param = segmentParam(seg)
            if (!param) return seg
            const { key, rest } = param
            const value = (params as Record<string, unknown>)[key]
            // Each value fills one path segment (a catch-all's, each of its '/'-separated ones) and names a folder in the
            // build: never empty, '.' or '..'. A backslash or NUL could step out of that folder once decoded.
            // __data.json and index.frag.html are a page's data and fragment files, so they can't also name a page.
            // An empty [[...rest]] is its folder itself.
            if (rest === 2 && value === '') return null
            const parts = typeof value === 'string' ? (rest ? value.split('/') : [value]) : []
            if (!parts.length || parts.some((v) => v === '' || v === '.' || v === '..' || v === DATA || v === FRAG || /[/\\\0]/.test(v))) {
              throw new Error(`${dataFile}: entries() gave ${JSON.stringify(value)} for "${key}"; ${rest ? 'each of its "/"-separated segments' : 'each value'} must be a non-empty string without ${rest ? '' : '"/" or '}"\\", and not ".", "..", "${DATA}" or "${FRAG}"${rest === 2 ? ' (or "" for the folder itself)' : ''}`)
            }
            return parts.map(encodeURIComponent).join('/')
          }).filter((seg) => seg !== null).join('/') || '/')
        }
      }
      for (const route of endpointRoutes.filter(built)) {
        if (route.keys.length) throw new Error(`${route.file}: a prerendered endpoint can't have params (it is written once, at its path)`)
        if (typeof (await route.load()).GET !== 'function') throw new Error(`${route.file}: prerender needs a GET, which the build calls once`)
        // Its file is public: a guard above it would never run (#872 review).
        const guard = guardFiles(route.file, folders).flat().map((name) => `/${name}`).find((name) => guards[name])
        if (guard) throw new Error(`${guard.slice(1)}: a guard runs per request, and ${route.path} is prerendered (a public file): drop its prerender, or move it out of the guarded folder`)
        // a dynamic page can answer its path too (#1846 review), whatever its mode: requests reach the page, so one file would be lost
        const page = match(route.path)?.route.file
        if (page) throw new Error(`${route.file}: ${route.path} is also a page (${page}), which answers it: rename one, or drop its prerender`)
        out.push(route.path)
      }
      return out.sort()
    },
    fetch(request, platform) {
      // The request's cookies (Set-Cookie on whatever answers it) and locals, filled by handle() before pages load,
      // with the values plugins provide; useLocals() reads them anywhere while the request runs.
      const jar = cookieJar(request, options.dev === true)
      const locals = {} as Locals
      provide(locals, { request, cookies: jar.cookies, ...(platform && { platform }) })
      hosts.set(locals, { platform, report: (err) => report(err, request, locals) })
      return withLocals(locals, () => answerRequest(request, platform, jar, locals))
    },
  }

  async function answerRequest(request: Request, platform: Platform | undefined, jar: ReturnType<typeof cookieJar>, locals: Locals): Promise<Response> {
    {
      if (platform) platforms.set(request, platform)
      const apply = (response: Response) => jar.apply(response, (err) => report(err, request, locals))
      // Signed cookies checked before anything reads them (#896·3)
      await jar.ready
      // Whether the answer depends on the visitor: then it is private, no-store unless it sets its own Cache-Control.
      const visitor = { only: false }
      // resolve(): this request's answer, made once however often handle() asks (and used when it returns nothing).
      let resolved: Promise<Response> | undefined
      let answered: Response | undefined // what resolve() gave: only that object keeps the answer's caching
      const resolve = () => {
        // What handle() put in locals before the page loads; a route built once wouldn't have it in production.
        if (!resolved && options.dev && options.hooks?.handle && Object.keys(locals).length) builtOnceWarning(request.url, 'sets locals for')
        return (resolved ??= answer(request, jar.cookies, locals, visitor).then((r) => (answered = r)))
      }
      // resolve()'s answer when handle() doesn't send it (answers with its own, or throws): its body is cancelled, so
      // an event stream behind it stops (#2001); unless something reads it (locked: a copy of the resolved answer, or a
      // stream of handle()'s that wraps it).
      const drop = () => void resolved?.then((r) => { if (r.body && !r.body.locked) r.body.cancel().catch(() => {}) }, () => {})
      // handle()'s own answer with a body: resolve()'s is dropped once that body is sent or cancelled, as that body may
      // read it late (a stream whose pull() takes it) (#2001 review)
      const after = (kept: Response): Response => {
        if (!resolved || !kept.body || kept.body === answered?.body) return kept.body ? kept : (drop(), kept)
        const reader = kept.body.getReader()
        const body = new ReadableStream<Uint8Array>({
          async pull(c) { const { done, value } = await reader.read().catch((err) => (drop(), Promise.reject(err))); if (done) c.close(), drop(); else c.enqueue(value) }, // an error drops it too
          cancel(why) { drop(); return reader.cancel(why) },
        })
        return new Response(body, { status: kept.status, statusText: kept.statusText, headers: kept.headers })
      }
      if (options.hooks?.handle) {
        let early: void | Response
        try {
          early = await timed('handle', 'src/server.ts', () => options.hooks!.handle!({ request, cookies: jar.cookies, locals, resolve }), () => answered)
        } catch (err) {
          drop()
          await report(err, request, locals)
          if (options.dev) throw err
          return await apply(failure(`src/server.ts: handle() failed: ${(err as Error)?.message ?? err}`, err))
        }
        // A Response of handle()'s own (a copy of the resolved one included) may be the visitor's: private. The
        // resolved Response itself is as private as the answer was.
        if (early instanceof Response && early !== answered) early = after(early)
        if (early instanceof Response) {
          // Prerendering, handle()'s own answer fails the build: prerender names it, as it does a load() (#848).
          const g = globalThis as { __clPrerender?: boolean; __clAnswered?: [string, string] }
          if (options.dev && early !== answered) builtOnceWarning(request.url, 'answers')
          if (g.__clPrerender && early !== answered) g.__clAnswered = ['handle() in src/server.ts', routeOf(request.url).path]
          // resolve()'s own answer has had its error() turned into a page already (or left plain): not again.
          const own = early === answered ? early : watched(early, 'src/server.ts: handle()', (err) => report(err, request, locals))
          const response = await apply(own === answered ? own : await errorAnswer(own, request, jar.cookies, locals, visitor))
          return privately(response, early !== answered || visitor.only || response.headers.has('set-cookie'))
        }
      }
      const response = await apply(await resolve())
      return privately(response, visitor.only || response.headers.has('set-cookie'))
    }
  }

  /**
   * The site's page for a status (src/pages/404.tscl, 403.tscl…) as the answer to `request`, at that status; undefined
   * when it doesn't render. Rendered within this request: handle() has run, and its locals and cookies are this
   * visitor's. So it is this visitor's answer: private (it may show what handle() put in locals). Folder guards run for it
   * only when it has its own load() (#1297): otherwise a root guard's redirect would leave a signed-out visitor plain
   * text. Whatever a guard answers then, the request keeps its plain answer (an error(403) for the 403 page: no loop).
   */
  async function sitePage(status: number, request: Request, cookies: Cookies, locals: Locals, visitor: { only: boolean }): Promise<Response | undefined> {
    visitor.only = true
    // Asked for as a GET (a HEAD stays one): a form POST that failed is shown the page, not the page's own POST (#2002)
    const statusRequest = new Request(new URL(`/${status}`, request.url), { method: request.method === 'HEAD' ? 'HEAD' : 'GET', headers: request.headers, signal: request.signal })
    // the same platform as the request it answers (#1711 review)
    const platform = platforms.get(request)
    if (platform) platforms.set(statusRequest, platform)
    const depth = depths.get(request)
    if (depth) depths.set(statusRequest, depth) // its load()'s fetches count from the request it answers (#872)
    const page = await answer(statusRequest, cookies, locals, visitor, true)
    // 200, or the page's own HTML at this status (its load() called status()); never an error() or a failure.
    if (page.status !== 200 && (page.status !== status || errorStatus(page) || !page.headers.get('content-type')?.startsWith('text/html'))) return undefined
    return new Response(request.method === 'HEAD' ? null : rootLinks(await page.text(), options.base ?? '/'), { status, headers: page.headers })
  }
  /** error(status)'s answer (#772): the site's page for the status for a page asked for; as it is for data and fragments, or without one. */
  async function errorAnswer(response: Response, request: Request, cookies: Cookies, locals: Locals, visitor: { only: boolean }): Promise<Response> {
    const status = errorStatus(response)
    if (!status) return response
    const { pathname } = new URL(request.url)
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    // An endpoint's path (no page there, as in answer()) keeps the plain answer, as data and fragments do.
    const plain = pathname.endsWith(`/${DATA}`) || (options.fragments && pathname.endsWith(`/${FRAG}`)) || !routes.some((r) => r.path === `/${status}`) || (!match(path) && matchEndpoint(path))
    const page = plain ? undefined : await sitePage(status, request, cookies, locals, visitor)
    if (!page) return request.method === 'HEAD' ? new Response(null, response) : response
    // error()'s own headers (a 401's WWW-Authenticate) stay; the page's (its content type) win.
    const own = new Set(page.headers.keys())
    for (const [key, value] of response.headers) if (!own.has(key)) page.headers.append(key, value)
    return page
  }

  /** The page route a request is for (a data or fragment address's page's), or its path when no page matches. */
  function routeOf(href: string): { path: string; page: boolean } {
    let { pathname } = new URL(href)
    for (const file of [DATA, FRAG]) if (pathname.endsWith(`/${file}`)) pathname = pageUrl(href, file).pathname
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
    const route = match(path)?.route.path
    return { path: route ?? path, page: route !== undefined }
  }
  /**
   * In development, handle() runs for every request; a static or client route runs it only when the build prerenders
   * it, without a visitor. What it did for one (answered, or set locals for a route with a load()) warns, once per route.
   */
  const warned = new Set<string>()
  function builtOnceWarning(href: string, did: string): void {
    const { path, page } = routeOf(href)
    const mode = page && modeFor(path, modes)
    if (!mode || mode === 'server' || warned.has(path)) return
    // Locals reach a page only through a load() (its own or a component's): a page without one can't miss them.
    const file = match(path)?.route.file
    if (did === 'sets locals for' && !(file && (data[`/${file.replace(/\.[^./]+$/, '.load.ts')}`] || options.componentLoaders?.[path]?.length))) return
    warned.add(path)
    console.warn(`[clarusjs] src/server.ts: handle() ${did} ${path}, but ${path} is '${mode}': built once, it runs handle() only at build time, without a visitor. Make it 'server' (routes: { '${path}': 'server' }) or move the logic to an endpoint.`)
  }

  /**
   * `statusPage`: the 404, 500 or another status's page for a request already answered (sitePage). Its folder guards run
   * only when it has a load() of its own, which may count on them (#1297); whatever answers, it is returned as is.
   */
  async function answer(request: Request, cookies: Cookies, locals: Locals, visitor: { only: boolean }, statusPage = false, inside = false): Promise<Response> {
    const onlyNotFound = !statusPage && !!(platforms.get(request) as Record<symbol, unknown> | undefined)?.[NOT_FOUND]
    // An endpoint answers where no page does (pages win a shared path).
    if (endpointRoutes.length && !onlyNotFound) {
      const path = new URL(request.url).pathname
      const trimmed = path.length > 1 ? path.replace(/\/+$/, '') : path
      const found = !match(trimmed) && matchEndpoint(trimmed)
      if (found) {
        // Its folders' guards first (#457), per request like the endpoint.
        try {
          // A prerendered one (#872) is built once, a public file: under a guard it fails, in dev too, as a static page does.
          const stop = inside ? undefined : await guarded(found.route.file, built(found.route), { request, params: found.params, cookies, locals, url: new URL(request.url), platform: platforms.get(request), fetch: fetchFor(request) })
          if (stop) {
            visitor.only = true
            // As callEndpoint() answers HEAD: the guard's answer without its body.
            return request.method === 'HEAD' ? new Response(null, stop) : stop
          }
        } catch (err) {
          await report(err, request, locals)
          if (options.dev) throw err
          return failure((err as Error).message, err)
        }
        // An endpoint's answer is the visitor's when the request carries credentials; without, it may be public data.
        visitor.only = request.headers.has('cookie') || request.headers.has('authorization')
        let mod: EndpointModule
        try {
          mod = await found.route.load()
        } catch (err) {
          await report(err, request, locals)
          if (options.dev) throw err
          return failure(`${found.route.file}: import failed: ${(err as Error)?.message ?? err}`, err)
        }
        const context = { request, params: found.params, cookies, locals, url: new URL(request.url), platform: platforms.get(request), fetch: fetchFor(request) }
        // For a defineHandler() without its own bodyLimit (#1619): its file's config.bodyLimit (#1609), its folders'
        // (+config.ts, #1621; api.dirs, #1620), else the site's; not enumerable, so not in what a handler spreads.
        Object.defineProperty(context, SITE_LIMIT, { value: fileLimit(mod) ?? folderLimit(found.route.file) ?? siteLimit })
        // A write from another site never reaches the endpoint: the trace names the check (#2121)
        const refused = refusedWrite(found.route.file, mod, request, options, !inside && hooked(found.route.file))
        if (refused) return timed('csrf', found.route.file, () => refused)
        // Its folders' +around.ts (#2127), after the guards and the cross-site write check (a hook may count or spend):
        // this same answer again, inside them. Answered by a hook alone, it's the visitor's, as a guard's answer is.
        if (!inside) {
          let inner: Response | undefined
          let wrapped: Response | undefined
          try {
            wrapped = await arounded(found.route.file, built(found.route), context, async () => (inner = await answer(request, cookies, locals, visitor, false, true)))
          } catch (err) {
            await report(err, request, locals)
            if (options.dev) throw err
            return failure((err as Error).message, err)
          }
          if (wrapped) {
            // Not the route's own answer (a hook's, with next() called or not): the visitor's, as handle()'s is
            if (wrapped !== inner) visitor.only = true
            if (request.method !== 'HEAD' || wrapped === inner) return wrapped
            // a hook's body HEAD doesn't send is cancelled, as an endpoint's own is (an event stream stops)
            if (wrapped.body && !wrapped.body.locked) wrapped.body.cancel().catch(() => {})
            return new Response(null, wrapped)
          }
        }
        const response = await timed('endpoint', found.route.file, () => callEndpoint(found.route.file, mod, context, { ...options, report }))
        if (response) return response
      }
    }
    {
      const pathname = new URL(request.url).pathname
      // '/guide/x/' is the same page as '/guide/x', in dev as on a static host.
      const trim = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)
      // <client route>/__data.json is that page's props, for the router. Only for a client route: anywhere else the
      // path is an ordinary page path (a server route may well have an [id] of "__data.json").
      let found = onlyNotFound ? null : match(trim(pathname))
      let wantsData = false
      if (!onlyNotFound && pathname.endsWith(`/${DATA}`)) {
        const owner = match(trim(pathname.slice(0, -DATA.length - 1) || '/'))
        if (owner && modeFor(owner.route.path, modes) === 'client') {
          found = owner
          wantsData = true
        }
      }
      // <static or server route>/index.frag.html: that page's fragment, for fragment navigation.
      let wantsFrag = false
      if (!onlyNotFound && options.fragments && !wantsData && pathname.endsWith(`/${FRAG}`)) {
        const owner = match(trim(pathname.slice(0, -FRAG.length - 1) || '/'))
        if (owner && modeFor(owner.route.path, modes) !== 'client') {
          found = owner
          wantsFrag = true
        }
      }
      // The page's own request, for its guards, load() and components: a fragment's address is how it travels, not where
      // the page is (#774), nor is a client route's data address (#782). Method, headers and cookies are the visitor's.
      const pageRequest = wantsFrag ? new Request(pageUrl(request.url, FRAG), request) : wantsData ? new Request(pageUrl(request.url, DATA), request) : request
      const url = new URL(pageRequest.url)
      // useId()'s prefix: the page's, so a page and its fragment make the same ids (a status page keeps the request's).
      if (!statusPage) stores.getStore()?.set(PREFIX, idPrefix(url.href))
      const head = request.method === 'HEAD'
      const plain = () => new Response(head ? null : 'Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
      // An unknown page gets src/pages/404.tscl (when there is one) with status 404; data and fragment requests don't.
      const notFound = async () => {
        if (pathname.endsWith(`/${DATA}`) || pathname.endsWith(`/${FRAG}`) || trim(pathname) === '/404' || !routes.some((r) => r.path === '/404')) return plain()
        return (await sitePage(404, request, cookies, locals, visitor)) ?? plain()
      }
      // error(status) from a guard or load() (#772); the status page itself answering one gets it plain (no loop).
      const errored = (response: Response) => (statusPage ? response : errorAnswer(response, request, cookies, locals, visitor))
      // A failing page: in development its error is thrown, for the dev server to show. Otherwise the details go to the
      // log and the visitor gets the site's 500 page (src/pages/500.tscl, given { status: 500 }), or plain text.
      const fail = async (message: string, err?: unknown): Promise<Response> => {
        if (request.signal.aborted) return gone() // a loader given the signal fails with it: no 500 page to render
        await report(err ?? new Error(message), request, locals)
        if (options.dev) throw err ?? new Error(message)
        const failed = failure(message, err)
        return page500(head ? new Response(null, failed) : failed)
      }
      // The site's 500 page in place of a plain 500 (`plain500`), when there is one and this isn't it, data or a fragment
      const page500 = async (plain500: Response): Promise<Response> => {
        if (wantsData || wantsFrag || trim(pathname) === '/500' || !routes.some((r) => r.path === '/500')) return plain500
        try {
          return (await sitePage(500, request, cookies, locals, visitor)) ?? plain500
        } catch {
          return plain500
        }
      }
      const mode = found && modeFor(found.route.path, modes)
      if (!found) return notFound()
      // Pages answer GET and HEAD, and POST a server page whose .load.ts exports it (#1754, below). RFC 9110 has a 405
      // say so in Allow, and OPTIONS asks for just that; after the route is found (#1923): a path no page has is a 404.
      if (!statusPage && request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'POST') {
        const load = data[`/${found.route.file.replace(/\.[^./]+$/, '.load.ts')}`]
        let post = false
        if (mode === 'server' && !wantsData && !wantsFrag && load) try { post = typeof (await load()).POST === 'function' } catch {}
        const allow = post ? 'GET, HEAD, POST' : 'GET, HEAD'
        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow } })
        return new Response('Method Not Allowed', { status: 405, headers: { allow, 'content-type': 'text/plain; charset=utf-8' } })
      }
      // A server route's page, fragment, redirect or error is rendered for this visitor.
      if (mode === 'server') visitor.only = true
      // A guarded client route (#1545): its data is the visitor's, its shell nobody's (no guards, no load()).
      const perData = wantsData && guardedData(found.route)
      const publicShell = mode === 'client' && !wantsData && guardedData(found.route)
      if (perData) visitor.only = true
      // A prerendered dynamic route only has the pages its entries() lists, as on a static host.
      try {
        if (mode !== 'server' && found.route.keys.length && !(await listed(found.route, found.params))) return notFound()
      } catch (err) {
        return fail(`${found.route.file}: entries() failed: ${(err as Error)?.message ?? err}`, err)
      }
      // Component loaders (#97) run on the server around the page's render; a client route renders in the browser.
      const componentFiles = options.componentLoaders?.[found.route.path] ?? []
      if (mode === 'client' && componentFiles.length) {
        return fail(`${found.route.file}: component loaders don't run in client routes yet (${componentFiles.map((f) => f.replace(/^\//, '')).join(', ')}); make the route 'static' or 'server'`)
      }
      // A guard over a route built once would never run in production: an error.
      if (mode === 'static' && !statusPage && !inside) {
        try {
          await guarded(found.route.file, true, { params: found.params, locals, request, cookies, url: new URL(request.url), platform: platforms.get(request), fetch: fetchFor(request) })
        } catch (err) {
          return fail((err as Error).message, err)
        }
      }
      // The 500 page is told its status, whether a failure shows it or it is visited (or prerendered) at /500.
      // The folders' guards (#457), before load(): for a client route, when its data is asked for.
      try {
        // A status page renders within this request, whatever its mode: its guards run per request when they run.
        const guard = !statusPage || data[`/${found.route.file.replace(/\.[^./]+$/, '.load.ts')}`]
        const stop = guard && !publicShell && !inside ? await guarded(found.route.file, !statusPage && mode !== 'server' && !perData, { params: found.params, locals, request: pageRequest, cookies, url, platform: platforms.get(request), fetch: fetchFor(request) }) : undefined
        if (stop) return errored(stop)
        // Its folders' +around.ts (#2127), after the guards, around the rest: this same answer again, inside them
        if (!inside && !statusPage && !publicShell) {
          // A cross-site write is refused before the hooks (#2127 review): a hook may count or spend
          const loadFile = `/${found.route.file.replace(/\.[^./]+$/, '.load.ts')}`
          // Any write, not only a POST the page takes: one it doesn't take is a 405 after the hooks, which mustn't see it
          if (!SAFE.has(request.method.toUpperCase()) && hooked(found.route.file)) {
            const m = data[loadFile] ? await data[loadFile]!() : undefined
            const refused = refusedWrite(loadFile.slice(1), { POST: m?.POST, csrf: m?.csrf }, request, options, true)
            if (refused) return timed('csrf', loadFile.slice(1), () => refused)
          }
          let inner: Response | undefined
          const wrapped = await arounded(found.route.file, mode !== 'server' && !perData, { params: found.params, locals, request: pageRequest, cookies, url, platform: platforms.get(request), fetch: fetchFor(request) }, async () => (inner = await answer(request, cookies, locals, visitor, false, true)))
          if (wrapped) {
            // A hook's error() gets the site's page for the status, as a guard's does (#2222); HEAD sends no body of its own
            const sent = wrapped === inner ? wrapped : await errored(wrapped)
            if (!head || sent === inner) return sent
            if (sent.body && !sent.body.locked) sent.body.cancel().catch(() => {})
            return new Response(null, sent)
          }
        }
      } catch (err) {
        return fail((err as Error).message, err)
      }
      // The client gone (#868): request.signal aborts, and no phase after the one that was running starts.
      if (request.signal.aborted) return gone()
      // ctx.status() (#1531): the status the page's own HTML is served with.
      let status = 200
      // #837 P1, #838 P4, #836 P2: the page's data block, filled by its loaders (seeds) and its render (shared island data)
      const shared: Table = { t: [], refs: new Map(), c: [] }
      let props: object = found.route.path === '/500' ? { status: 500, ...found.params } : found.params
      const dataFile = found.route.file.replace(/\.[^./]+$/, '.load.ts')
      let mod: DataModule | undefined
      try {
        mod = data[`/${dataFile}`] ? await data[`/${dataFile}`]!() : undefined
      } catch (err) {
        return fail(`${dataFile}: import failed: ${(err as Error)?.message ?? err}`, err)
      }
      if (request.signal.aborted) return gone()
      // A form post to the page (#1754): its .load.ts's POST answers, CSRF-checked as an endpoint is, after the guards.
      // fail() (or a form body that failed its schema) renders the page again at that status, load() given `posted`.
      let posted: Posted | undefined
      let cacheControl: string | undefined // cache() in load() (#2154)
      // Its headers on the page, its fragment and its data: a public one varies by Cookie (a signed-in visitor's differs)
      const cached = (): Record<string, string> => cacheControl === undefined || request.method === 'POST' ? {} : { 'cache-control': cacheControl, ...(wholly(cacheControl) ? {} : { vary: 'Cookie, Authorization' }) }
      if (request.method === 'POST') {
        const refuse = (why = '') => new Response(`Method Not Allowed${why}`, { status: 405, headers: { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' } })
        if (wantsData || wantsFrag || statusPage || typeof mod?.POST !== 'function') return refuse()
        if (mode !== 'server') return refuse(`: ${found.route.path} takes a POST only as a 'server' route (routes in vite.config.ts): a static or client route is built once, as files`)
        const context = { request, params: found.params, cookies, locals, url, platform: platforms.get(request), fetch: fetchFor(request) }
        Object.defineProperty(context, SITE_LIMIT, { value: fileLimit(mod) ?? folderLimit(found.route.file) ?? siteLimit })
        const refused = refusedWrite(dataFile, { POST: mod!.POST, csrf: mod!.csrf }, request, options)
        if (refused) return timed('csrf', dataFile, () => refused)
        const answer = (await timed('endpoint', dataFile, () => callEndpoint(dataFile, { POST: mod!.POST, csrf: mod!.csrf }, context, { ...options, report })))!
        posted = (answer as unknown as Record<symbol, Posted | undefined>)[FAILED]
        // Its action failed (threw): the site's 500 page, as a GET whose load() throws gets (#2002)
        if (!posted) return failures.has(answer) ? page500(answer) : answer
        status = answer.status
        if (request.signal.aborted) return gone()
      }
      if (mod?.load && !publicShell) {
        let loaded: unknown
        try {
          // A route that isn't 'server' is built once for everyone: its load() can't use a visitor's cookies or headers.
          const once = modeFor(found.route.path, modes) !== 'server' && !perData
          const setStatus = (code: number) => {
            if (once) throw new Error(`${found.route.path} sets its status, but static and client routes are built once, as files a host serves with 200: make it 'server' (routes in vite.config.ts)`)
            if (!Number.isInteger(code) || (code !== 200 && (code < 400 || code > 599))) throw new Error(`status(${code}): a page is served with 200 or an error status (400 to 599)`)
            status = code
          }
          // #2154: the answer's Cache-Control, for a page the same for everybody. Not for a request with credentials
          // (a Cookie, an Authorization header), which stays private, no-store unless the value is private itself.
          const setCache = (value: string) => {
            if (once) throw new Error(`${found.route.path} sets its Cache-Control with cache(), but static and client routes are built once, as files: their headers come from the headers option (vite.config.ts), or make it 'server'`)
            if (typeof value !== 'string' || !/^[\x20-\x7e]+$/.test(value) || !value.trim()) throw new Error(`cache(${JSON.stringify(value)}): a Cache-Control value, such as 'public, max-age=60'`)
            const shared = !wholly(value)
            if (!shared || !(request.headers.has('cookie') || request.headers.has('authorization'))) cacheControl = value.trim()
            else cacheControl = undefined
          }
          // waitUntil() in it is refused, as status() and cache() are (#2231)
          const host = hosts.get(locals)
          if (host) host.once = once ? found.route.path : undefined
          const run = () => mod.load!({ params: found.params, locals, status: setStatus, cache: setCache, platform: platforms.get(request), fetch: fetchFor(request, !once), ...(once ? builtOnce(found.route.path, pageRequest, url) : { request: pageRequest, cookies, url }), ...(posted && { posted }) })
          // Prerendering a client page: its shell's load() is its __data.json's too (prerender asks for both, in that
          // order), so the shell's head and the data describe the same page. The data request takes it. A server (or dev)
          // loads on every request: a shell nobody asks the data for would otherwise stay here.
          const g = globalThis as { __clPrerender?: boolean; __clManifestRead?: boolean }
          const key = mode === 'client' && g.__clPrerender ? `${found.route.path}\0${JSON.stringify(found.params)}` : undefined
          const shell = key === undefined ? undefined : wantsData ? shellLoads.get(key) : shellLoads.set(key, { p: (async () => run())() }).get(key)
          if (key !== undefined && wantsData) shellLoads.delete(key)
          // thrown or returned, a Response is the answer (#1939)
          loaded = await answered(() => timed('load', dataFile, () => shell?.p ?? pageData.run(shared, run)))
          // The shell notes whether its load() read the manifest (readManifest()); the data request that takes it
          // says so again, as prerender resets that per route: the second pass then writes both again.
          if (shell) shell.read = g.__clManifestRead ||= shell.read
        } catch (err) {
          return fail(`${dataFile}: load() failed: ${(err as Error)?.message ?? err}`, err)
        }
        // A Response (such as redirect()) is the answer, for the page as for its fragment or data: a navigator
        // that followed a redirect then loads the target page normally.
        if (loaded instanceof Response) {
          // Prerendering, a page that answers with anything but itself fails the build: prerender names who answered.
          const g = globalThis as { __clPrerender?: boolean; __clAnswered?: [string, string] }
          if (g.__clPrerender) g.__clAnswered = [dataFile, found.route.path]
          return errored(watched(loaded, `${dataFile}: load()`, (err) => report(err, request, locals)))
        }
        if (loaded === null || typeof loaded !== 'object' || Array.isArray(loaded)) {
          return fail(`${dataFile}: load() must return an object of page inputs (or a Response, such as redirect()), got ${Array.isArray(loaded) ? 'an array' : loaded === null ? 'null' : typeof loaded}`)
        }
        ;(globalThis as { __clLoaderRan?: boolean }).__clLoaderRan = true // recorded by prerender for the manifest
        props = { ...props, ...loaded }
      }
      if (request.signal.aborted) return gone()
      if (wantsData) {
        let data: string
        // Data the browser can't take (a function, a class instance) is a 500, reported, as island props are (#1936)
        try {
          data = toBrowser(props)
          checkData(`${found.route.path} data`, props, data)
        } catch (err) {
          return fail(`${dataFile}: the page's data can't be sent to the browser: ${(err as Error)?.message ?? err}`, err)
        }
        // [build id, props] (#1043; null in dev): the router loads the page normally for data from another deploy.
        // At the status load() set (#1937): the router shows the site's 404 or 500 page for one that isn't ok.
        return new Response(head ? null : safeJson(`[${JSON.stringify(options.build ?? null)},${data}]`), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cached() } })
      }
      // Every component loader the page uses, side by side; then a synchronous render that reads their results.
      let componentData = new Map<string, object>()
      if (componentFiles.length) {
        const once = mode !== 'server'
        const refuse = () => { throw new Error("status() sets a page's status: call it in the page's own load()") }
        const noCache = () => { throw new Error("cache() sets a page's Cache-Control: call it in the page's own load()") }
        const context = { params: found.params, locals, status: refuse, cache: noCache, platform: platforms.get(request), fetch: fetchFor(request, !once), ...(once ? builtOnce(found.route.path, pageRequest, url) : { request: pageRequest, cookies, url }) }
        try {
          componentData = new Map(await Promise.all(componentFiles.map(async (file) => {
            const name = file.replace(/^\//, '')
            const mod = await options.componentData?.[file]?.()
            let value: unknown
            try {
              value = request.signal.aborted ? {} : await pageData.run(shared, () => mod?.load?.(context)) // gone: answered below
            } catch (err) {
              throw Object.assign(new Error(`${name}: load() failed: ${(err as Error)?.message ?? err}`), { cause: err })
            }
            // #2145: only a page's own load() answers (check says so too, in the .load.ts)
            if (value instanceof Response) {
              const layout = name.endsWith('+layout.load.ts')
              throw new Error(`${name}: ${layout ? "a layout's" : "a component's"} load() may only return its inputs, never a Response: to answer a request (error(), redirect()), use a +guard.ts in ${layout ? 'its' : "the page's"} folder`)
            }
            if (value === null || typeof value !== 'object' || Array.isArray(value)) {
              throw new Error(`${name}: load() must return an object of the component's inputs, got ${Array.isArray(value) ? 'an array' : value === null ? 'null' : typeof value}`)
            }
            return [name.replace(/\.load\.ts$/, '.tscl'), value as object] as const
          })))
        } catch (err) {
          return fail((err as Error).message, err)
        }
        if (request.signal.aborted) return gone()
      }
      let html = ''
      // ponytail: a guarded client route's shell has the site's head only (its page needs its data to render); a
      // per-page title there needs a load()-free head export.
      if (!publicShell) try {
        const module = await found.route.load()
        if (request.signal.aborted) return gone()
        // Awaited: a page or a component in it may await in its <script server> (#430). Component loaders' data is
        // this render's, even while it waits (see loaded() in runtime/server.ts).
        // The route goes to the page's folder and config layouts (#456): their path and params.
        // l: 1, a page, which takes no attributes from its props (#1893)
        html = await timed('render', found.route.file, () => pageData.run(shared, () => loadedStore.run(componentData, () => module.render(props, undefined, { route: { path: pagePath(pathname, wantsFrag), params: found.params }, l: 1 }))))
      } catch (err) {
        return fail(`${found.route.file}: render failed: ${(err as Error)?.message ?? err}`, err)
      }
      // client routes swap the whole body (the router), so a region doesn't matter there
      try {
        checkPage(found.route.path, html, { fragments: options.fragments && mode !== 'client', table: shared.t, seeds: shared.c })
        html = withData(html, shared, stores.getStore()?.get(SENT) as Set<object> | undefined)
      } catch (err) {
        return fail(`${found.route.file}: ${(err as Error).message}`, err)
      }
      // A page that isn't a whole document is put in a minimal one, so every page's head is completed the same way.
      // site.lang (#1070), else en; a page in another language writes its own <html lang> (or a layout does).
      const mask = masker()
      if (!/<html[\s>]/i.test(mask(html))) html = `<!doctype html><html lang="${escape(options.site?.lang ?? 'en')}"><head><meta charset="utf-8">${viewport}<title>clarusjs</title></head><body>${html}</body></html>`
      try {
        html = completeHead(html, mask, { ...options.head, site: options.site, base: options.base }, { route: found.route.path, path: pagePath(pathname, wantsFrag), status })
      } catch (err) {
        return fail(`${found.route.file}: ${(err as Error).message}`, err)
      }
      if (mode === 'client') {
        // The page rendered here, with its built-once load(), only for its head: the shell takes its own tags (title,
        // description, social card) and <html> attributes (lang), so a shared link unfurls without JavaScript (#852).
        // The router renders the page itself in the browser.
        const masked = mask(html)
        const open = /<html\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(masked)
        const attrs = open ? html.slice(open.index + 5, open.index + open[0].length - 1) : ''
        // In matching order (static before dynamic, as on the server): the router takes the first match.
        const client = options.client ?? {}
        const prefix = (options.base ?? '/').replace(/\/$/, '')
        const table = routes.filter((r) => client[r.path]).map((r) => ({ p: (prefix + r.path).replace(/(.)\/$/, '$1'), r: client[r.path]! }))
        const shell = `<!doctype html><html${attrs}><head><meta charset="utf-8">${viewport}` +
          // Every client page's stylesheets: the router keeps the head, so this is all they get.
          // ...and the 404 and 500 pages', which the router shows when a first render fails (data-base: where they are).
          links(routes.filter((r) => client[r.path] || r.path === '/404' || r.path === '/500').flatMap((r) => options.css?.[r.path] ?? [])) +
          `<style>cl-island{display:contents}</style><script type="application/json" id="cl-routes" data-title="${escape(options.head?.titleTemplate ?? '%s')}"${options.build ? ` data-build="${escape(options.build)}"` : ''} data-base="${escape(options.base ?? '/')}">${safeJson(JSON.stringify(table))}</script>` +
          `<script type="module" src="${loaderUrl}"></script><script type="module" src="${options.routerUrl ?? '/cl-router.js'}"></script>` +
          '</head><body><noscript>This page is rendered in the browser and needs JavaScript.</noscript></body></html>'
        // Site tags and transformHead apply to the shell; then its page's tags (titled already) replace the same keys.
        const { titleTemplate: _, ...siteHead } = options.head ?? {}
        let page: string
        try {
          page = withPageTags(completeHead(shell, mask, { ...siteHead, site: options.site, base: options.base }, { route: found.route.path, path: pagePath(pathname, false) }), html, mask)
        } catch (err) {
          return fail(`${found.route.file}: ${(err as Error).message}`, err)
        }
        return new Response(head ? null : page, { headers: { 'content-type': 'text/html; charset=utf-8' } })
      }
      if (wantsFrag) {
        // The page's stylesheet links go right after its title, so fragment navigation can load any that are missing;
        // then its keyed head tags (#849 P8), which it swaps in for the old page's, and its head's own sheets (#1968).
        const fragment = toFragment(html).replace(/^(<title\b[^>]*>[\s\S]*?<\/title\s*>)/i, (t) => { const own = pageLinks(found.route); return t + own + buildMeta + preloadLinks(mask(html)) + fragmentTags(html, mask, own) })
        return new Response(head ? null : fragment, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...cached() } })
      }
      const visible = mask(html)
      const hasIslands = visible.includes('<cl-island ')
      // Only pages with islands get a script, and only the loader; it fetches each island's own chunk. With fragment
      // navigation every page gets the navigation script instead, which brings the loader for islands that arrive.
      const nav = options.fragments === true
      const sheet = pageLinks(found.route)
      const style = sheet + buildMeta + (hasIslands || nav ? '<style>cl-island{display:contents}</style>' : '') // islands never affect layout
      const scriptUrl = nav ? options.navUrl ?? '/cl-nav.js' : hasIslands ? loaderUrl : undefined
      const script = scriptUrl ? `<script type="module" src="${scriptUrl}"></script>` : ''
      const body = fullDocument(html, style + pagePreloads(mask(html), scriptUrl, hasIslands), script, mask)
      return new Response(head ? null : body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...cached() } })
    }
  }
  // h() writes URLs with this handler's base (a CDN base: page links stay on the site)
  const respond = handler.fetch
  const base = /^https?:\/\//.test(options.base ?? '/') ? '/' : (options.base ?? '/')
  const trace = options.trace
  const heardBy = options.hooks?.handleTrace
  handler.fetch = async (request, platform) => {
    const store = new Map<object, unknown>([[PREFIX, idPrefix(request.url)], [COOKIE, request.headers.get('cookie')]])
    const steps: TraceStep[] = []
    if (trace || heardBy) store.set(TRACE, steps)
    const t = performance.now()
    // Each request its own page table (#837 P1): one a load() fetches in process never writes into the outer page's
    const response = await viewApp.run(viewsId, () => viewBase.run(base, () => stores.run(store, () => spaces.run(undefined, () => pageData.exit(() => respond(request, platform))))))
    const ms = since(t)
    // #1113: after the answer, not awaited; a copy of the steps, without the dev trace's `answered`.
    if (heardBy) {
      const error = store.get(FAILED_WITH)
      const heard = { request, status: response.status, ms, steps: steps.map(({ step, file, ms }) => ({ step, file, ms })), ...(store.has(FAILED_WITH) ? { error } : {}) }
      Promise.resolve().then(() => heardBy(heard)).catch((err) => console.error('[clarusjs] src/server.ts: handleTrace() failed', err))
    }
    return trace ? trace(request, response, steps, ms) : response
  }
  return handler
}

/** A 500 that tells the visitor nothing internal; the details go to the server log (and the build's output). */
/**
 * #837 P1: the page's data block, at the end of its swap region (so a fragment carries it with the islands it is for),
 * else before </body>, else at the end. Nothing when no island shared or sent a large value. JSON with <, > and & escaped
 * (`\u003c`…), so text in the data can't end the script.
 */
function withData(html: string, data: Table, sent?: Set<object>): string {
  if (!data.t.length && !sent?.size && !data.c.length) return html
  // Data an island was given is its one copy in the table: a seed or a store holding it refers to it
  const ref = refIn(data) // while unchanged since
  // sent stores by key, as the request left them (#836 P2); two stores with one key would be sent as one
  const named = new Map<string, object>()
  for (const x of sent ?? []) {
    const key = (x as { key: string }).key
    if (named.has(key)) throw new Error(`[clarusjs] two stores have the key "${key}": each store sent to the browser needs its own`)
    named.set(key, x)
  }
  // through the encoder, as one object: a key like "$cl" is data, not a tag
  const s = named.size ? `,"s":${toBrowser(Object.fromEntries([...named].map(([k, x]) => [k, (x as { get(): unknown }).get()])), 'store', undefined, ref)}` : ''
  // cache seeds (#838 P4): the browser times them by its own clock, as they arrive
  const c = data.c.length ? `,"c":${toBrowser(data.c, 'seed', undefined, ref)}` : ''
  const block = `<script type="application/json" id="cl-data">${`{"t":[${data.t.join(',')}]${s}${c}}`.replace(/[<>&\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)}</script>`
  const masked = maskRaw(html)
  const region = swapRegion(masked)
  const at = region ? masked.lastIndexOf('</', region[1] - 1) : masked.lastIndexOf('</body>') // the region's own end tag
  return at === -1 ? html + block : html.slice(0, at) + block + html.slice(at)
}

/** The page's own path: no trailing slash (but '/'), and without index.frag.html for a fragment. */
function pagePath(pathname: string, fragment: boolean): string {
  const path = fragment ? pathname.slice(0, -FRAG.length) : pathname
  return path.replace(/(.)\/+$/, '$1') || '/'
}

/** A fragment's or a data request's URL as its page's: without /index.frag.html or /__data.json (the query kept). */
function pageUrl(url: string, file: string): URL {
  const page = new URL(url)
  page.pathname = page.pathname.slice(0, -file.length).replace(/(.)\/+$/, '$1') || '/'
  return page
}

/** The answer to a request whose client has gone (#868): nobody reads it. nginx's "client closed request". */
const gone = () => new Response(null, { status: 499 })

// The plain 500s failure() made: a page's form POST that failed is shown the site's 500 page instead (#2002)
const failures = new WeakSet<Response>()
function failure(message: string, err?: unknown): Response {
  // The error itself after the line: its stack and cause are what a production error is debugged from.
  if (err === undefined) console.error(`[clarusjs] ${message}`)
  else console.error(`[clarusjs] ${message}`, err)
  const out = new Response('Internal Server Error', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  failures.add(out)
  return out
}

/**
 * A page's fragment: its <title>, then the element marked data-cl-swap (the region fragment navigation replaces), or
 * its <body> when nothing is marked. Comments are ignored when looking; nested tags of the same name are balanced.
 * @internal clarusjs's own build and server code call this; apps don't.
 */
export function toFragment(html: string): string {
  // Comments and raw-text contents (scripts, styles, textareas, the title) can hold tag-shaped text: blank them out.
  const masked = maskRaw(html)
  const title = /<title\b[^>]*>[\s\S]*?<\/title\s*>/i.exec(masked)
  // The page's language and direction (#904): its <html> tag's lang and dir, after the title (the parser puts a later
  // <html> start tag's attributes on the root element, and the fragment must start with its title). A value keeps its
  // entities; only a quote is escaped, for the double quotes it goes in.
  // The tag and its attributes are read whole, quoted values included (#1590 review): a > or a lang= inside one is text.
  const root = /<html\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(masked)
  const attrs = root ? [...html.slice(root.index + 5, root.index + root[0].length - 1).matchAll(/([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)]
    .filter((m) => /^(lang|dir)$/i.test(m[1]!) && m[0].includes('='))
    .map((m) => ` ${m[1]!.toLowerCase()}="${(m[2] ?? m[3] ?? m[4]!).replaceAll('"', '&quot;')}"`).join('') : ''
  const titleHtml = (title ? html.slice(title.index, title.index + title[0].length) : '<title>clarusjs</title>') + (attrs && `<html${attrs}>`)
  // The first element that carries a data-cl-swap attribute (boolean or with a value), attributes parsed properly.
  const region = swapRegion(masked)
  if (region) return titleHtml + html.slice(...region)
  const open = /<body\b[^>]*>/i.exec(masked)
  const close = masked.lastIndexOf('</body>')
  if (!open || close === -1) return `${titleHtml}<body>${html}</body>`
  return titleHtml + html.slice(open.index, close) + '</body>'
}

/**
 * Same length as `html`, with every HTML comment and the contents of every <script> and <style> blanked out, so tags
 * found in it are real tags (not text in a comment or a string in a script) and positions are valid in `html`.
 */
/** @internal Exported for its tests (#2150). */
export function maskComments(html: string): string {
  // One pass, in document order (#1956): a '<!--' in a script's text isn't a comment, and a <script> in a comment isn't
  // one. #2150: only what could read as a tag is blanked, and nothing is built when nothing is: a comment with no '<'
  // in it (clarusjs's own markers, <!--[r-->) or a <script src> with no text can't, so most pages come back as they are.
  // Comments are found with indexOf (a page of rows has thousands: no match object each), tags with a regex. Every
  // search goes forward only: the next comment is kept until the scan passes it, and a search that found nothing
  // isn't made again (no '-->' past one '<!--' is none past a later one; the same for a </script> or </style>).
  const tagAt = (from: number) => { OPEN.lastIndex = from; return OPEN.exec(html) }
  const unclosed = { script: false, style: false }
  let out = ''
  let last = 0
  let i = 0
  let tag = tagAt(0)
  let c = html.indexOf('<!--')
  for (;;) {
    if (c !== -1 && c < i) c = html.indexOf('<!--', i)
    if (tag && (c === -1 || tag.index < c)) {
      const from = tag.index + tag[0].length
      const kind = tag[1]!.toLowerCase() as 'script' | 'style'
      const close = CLOSE[kind]
      close.lastIndex = from
      const end = unclosed[kind] ? null : close.exec(html)
      if (!end) { unclosed[kind] = true; tag = tagAt(tag.index + 1); continue } // not closed: left as it is, as the regex had it
      if (end.index > from) { out += html.slice(last, from) + blank(end.index - from); last = end.index }
      i = end.index + end[0].length
      tag = tagAt(i)
      continue
    }
    if (c === -1) break
    const end = html.indexOf('-->', c + 4)
    if (end === -1) { c = -1; continue } // not closed: not a comment, as the regex had it, and no later one closes
    const lt = html.indexOf('<', c + 4)
    if (lt !== -1 && lt < end) { out += html.slice(last, c) + blank(end + 3 - c); last = end + 3 }
    i = end + 3
    if (tag && tag.index < i) tag = tagAt(i) // a tag inside the comment isn't one
  }
  return last === 0 ? html : out + html.slice(last)
}
const OPEN = /<(script|style)\b[^>]*>/gi
const CLOSE = { script: /<\/script\s*>/gi, style: /<\/style\s*>/gi }
// Spaces, as a slice of one string (not a string of its own per comment, as repeat() makes)
const SPACES = ' '.repeat(4096)
const blank = (n: number) => (n <= SPACES.length ? SPACES.slice(0, n) : ' '.repeat(n))

/** maskComments, computed once per string: a response's lookups share one mask per version of its page (#917·6). */
/**
 * @internal Whether the page's first tag is its doctype, past whitespace and comments (a comment with no '<' stays in
 * the mask: #2150). One scan forward: a page of many comments and no doctype costs its length, no more.
 */
export function startsWithDoctype(html: string): boolean {
  let i = 0
  for (;;) {
    while (i < html.length && /\s/.test(html[i]!)) i++
    if (!html.startsWith('<!--', i)) return html.slice(i, i + 9).toLowerCase() === '<!doctype'
    const end = html.indexOf('-->', i + 4)
    if (end === -1) return false
    i = end + 3
  }
}
function masker(): (html: string) => string {
  const seen = new Map<string, string>()
  return (html) => {
    let masked = seen.get(html)
    if (masked === undefined) seen.set(html, (masked = maskComments(html)))
    return masked
  }
}

/** A page whose layout renders the whole document: add the doctype if missing, and put style/script in place. */
function fullDocument(html: string, style: string, script: string, mask: (html: string) => string): string {
  const masked = mask(html)
  // A BOM or a comment may come first (\s covers U+FEFF; comments are masked to spaces).
  const doctype = startsWithDoctype(masked) ? '' : '<!doctype html>'
  // Both places are found in the one mask: style before </head>, script before the last </body> (else at the end).
  const end = (at: number) => (at === -1 ? html.length : at)
  const head = end(masked.search(/<\/head>/i))
  const body = end([...masked.matchAll(/<\/body>/gi)].at(-1)?.index ?? -1)
  return doctype + (head <= body
    ? html.slice(0, head) + style + html.slice(head, body) + script + html.slice(body)
    : html.slice(0, body) + script + html.slice(body, head) + style + html.slice(head))
}

/**
 * The 404 page is served at any depth (/a/b/c), so its relative links (href, src) are resolved from the site root:
 * 'guide' means <base>guide wherever the visitor is.
 * @internal clarusjs's own build and server code call this; apps don't.
 */
export function rootLinks(html: string, base: string): string {
  return html.replace(/(\s(?:href|src)=")([^"]*)"/gi, (all, attr: string, url: string) => {
    if (/^(?:[a-z][\w+.-]*:|\/|#|\?)/i.test(url)) return all
    const resolved = new URL(url.replace(/&amp;/g, '&'), `http://x${base}`)
    return `${attr}${(resolved.pathname + resolved.search + resolved.hash).replace(/&/g, '&amp;')}"`
  })
}

// #2154: whether a Cache-Control keeps the whole answer out of shared caches: private or no-store as a directive of its
// own (not private="Set-Cookie", which covers one field, nor an extension named private-…)
const wholly = (cc: string) => cc.split(',').some((d) => /^(private|no-store)$/i.test(d.trim()))

// A cookie name: an RFC 6265 token (no spaces, separators or controls).
const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/


// #896·3: signed cookies. COOKIE_SECRET holds secrets separated by commas: the first signs, every one verifies, so a
// new one goes first and an old one is dropped once its cookies have expired. HMAC-SHA256 over name=value: a value
// moved to another cookie doesn't verify. Read per request (cheap), so a changed variable needs no restart.
const secrets = (): string[] | string => {
  const raw = globalThis.process?.env?.COOKIE_SECRET
  if (!raw) return "COOKIE_SECRET isn't set"
  const list = raw.split(',').map((x) => x.trim())
  return list.some((x) => x.length < 32) ? 'COOKIE_SECRET: each secret needs at least 32 characters (comma-separated, the first signs)' : list
}
const keys = new Map<string, Promise<CryptoKey>>()
const keyOf = (secret: string) => {
  let key = keys.get(secret)
  if (!key) keys.set(secret, (key = crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])))
  return key
}
const signed = (name: string, value: string) => new TextEncoder().encode(`${name}=${value}`)

/** The request's cookies, and `apply(response)`: the response with a Set-Cookie for each cookie set or deleted. */
function cookieJar(request: Request, dev: boolean): { cookies: Cookies; ready: Promise<void>; apply(response: Response, lost?: (err: Error) => Promise<void>): Promise<Response> } {
  const incoming = new Map<string, string>()
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=')
    if (at < 1) continue
    const name = part.slice(0, at).trim()
    const raw = part.slice(at + 1).trim().replace(/^"(.*)"$/, '$1')
    let value = raw
    try { value = decodeURIComponent(raw) } catch {}
    if (!incoming.has(name)) incoming.set(name, value)
  }
  const current = new Map(incoming)
  // Signed cookies whose signature verifies (value.signature, the signature 43 base64url characters), checked before
  // handle() runs (ready), then this request's own signed writes.
  const verified = new Map<string, string>()
  const ready = (async () => {
    const list = secrets()
    if (typeof list === 'string') return
    for (const [name, value] of incoming) {
      const dot = value.length - 44
      if (dot < 0 || value[dot] !== '.' || !/^[\w-]{43}$/.test(value.slice(dot + 1))) continue
      const mac = Uint8Array.from(atob(value.slice(dot + 1).replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0))
      for (const secret of list) {
        // verify() compares in constant time
        if (await crypto.subtle.verify('HMAC', await keyOf(secret), mac, signed(name, value.slice(0, dot)))) { verified.set(name, value.slice(0, dot)); break }
      }
    }
  })()
  const sure = (what: string) => {
    const list = secrets()
    if (typeof list === 'string') throw new Error(list.startsWith('COOKIE_SECRET:') ? list : `${what}, but ${list}`)
    return list
  }
  const out = new Map<string, string | Promise<string>>() // name (and path, domain) → Set-Cookie value (a signed one once signed)
  const given = new Map<string, CookieOptions>() // the same key → the options set() gave it, for a delete() after it
  // a signed value: its signature to come (base64url, nothing to encode), after the value encoded here
  let sent = false // #1925: once the response has its headers, a cookie set after (in a stream) would be lost
  const write = (name: string, value: string, o: CookieOptions, mac?: Promise<string>) => {
    if (sent) throw new Error(`cookies: ${name} is set after the response was sent (its headers with it): set cookies before returning the response, not while its body streams`)
    if (!TOKEN.test(name)) throw new Error(`cookies.set: ${JSON.stringify(name)} isn't a valid cookie name`)
    const path = o.path ?? '/'
    // Browsers drop a __Secure- cookie without Secure, and a __Host- one that also has a Path other than / or a
    // Domain (prefixes compared ignoring case): refused here, where the mistake is, not lost in the browser.
    const host = /^__host-/i.test(name)
    const prefixed = host || /^__secure-/i.test(name)
    if (prefixed && o.secure === false) throw new Error(`cookies.set: ${name} must be secure (its prefix says so)`)
    if (o.partitioned && o.secure === false) throw new Error(`cookies.set: ${name} must be secure (browsers drop a partitioned cookie without Secure)`)
    if (host && (path !== '/' || o.domain !== undefined)) throw new Error(`cookies.set: ${name} must have path '/' and no domain (its __Host- prefix says so)`)
    // An attribute value ends at ';': one with ;, a comma, whitespace or a control character would add attributes.
    for (const [key, v] of [['path', path], ['domain', o.domain]] as const) if (v !== undefined && /[;,\s\x00-\x1f\x7f]/.test(v)) throw new Error(`cookies.set: ${key} ${JSON.stringify(v)} has a character a cookie attribute can't hold`)
    // A lifetime that isn't one (NaN, Infinity, an invalid Date) is refused, not written as Max-Age=NaN (#2005)
    if (o.maxAge !== undefined && !Number.isFinite(o.maxAge)) throw new Error(`cookies.set: ${name}'s maxAge ${o.maxAge} isn't a number of seconds`)
    if (o.expires !== undefined && !(o.expires instanceof Date && Number.isFinite(o.expires.getTime()))) throw new Error(`cookies.set: ${name}'s expires isn't a valid Date`)
    let header = `; Path=${path}`
    if (o.domain) header += `; Domain=${o.domain}`
    if (o.maxAge !== undefined) header += `; Max-Age=${Math.floor(o.maxAge)}`
    if (o.expires) header += `; Expires=${o.expires.toUTCString()}`
    if (o.httpOnly ?? true) header += '; HttpOnly'
    header += `; SameSite=${({ lax: 'Lax', strict: 'Strict', none: 'None' } as const)[o.sameSite ?? 'lax']}`
    // Secure unless the Vite dev server answers: never guessed from the request's URL, which behind a proxy can be
    // http://localhost in production. (Browsers accept Secure cookies on http://localhost, so vite preview works.)
    // and SameSite=None in dev too: browsers drop it without Secure (#2006)
    if (o.secure ?? (prefixed || o.partitioned || o.sameSite === 'none' || !dev)) header += '; Secure'
    if (o.partitioned) header += '; Partitioned'
    if (o.priority) header += `; Priority=${({ low: 'Low', medium: 'Medium', high: 'High' } as const)[o.priority]}`
    // encoded now, signed or not: a value that can't be (a lone surrogate) throws in set(), not in a promise
    const encoded = `${name}=${encodeURIComponent(value)}`
    // #1950: browsers drop a cookie whose name and value pass 4096 bytes (RFC 6265bis), silently: refused here. A
    // signature adds 44 (a dot, then 43 base64url characters).
    const size = encoded.length - 1 + (mac ? 44 : 0)
    if (size > 4096) throw new Error(`cookies.set: ${name} is ${size} bytes (name and value${mac ? ', signed' : ''}, encoded): browsers drop a cookie over 4096 bytes; keep a key in the cookie and the data on the server`)
    const signedHeader = mac?.then((m) => `${encoded}.${m}${header}`)
    signedHeader?.catch(() => {}) // a write replaced before apply() is never awaited: no unhandled rejection
    out.set(`${name};${path};${o.domain ?? ''}`, signedHeader ?? encoded + header)
    given.set(`${name};${path};${o.domain ?? ''}`, { ...o }) // a copy: the caller may change theirs
  }
  return {
    cookies: {
      get(name, options) {
        if (!options?.signed) return current.get(name)
        sure(`cookies.get: ${name} is read signed`)
        return verified.get(name)
      },
      getAll: () => Object.fromEntries(current),
      set(name, value, { signed: sign, ...options } = {}) {
        if (sign) {
          const secret = sure(`cookies.set: ${name} is signed`)[0]!
          const mac = keyOf(secret).then((key) => crypto.subtle.sign('HMAC', key, signed(name, value)))
          write(name, value, options, mac.then((m) => btoa(String.fromCharCode(...new Uint8Array(m))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')))
          verified.set(name, value)
        } else {
          write(name, value, options)
          verified.delete(name)
        }
        current.set(name, value)
      },
      delete(name, options = {}) {
        // An expired cookie with the attributes it was set with (Max-Age=0 after them, so it reads as a removal):
        // those set() gave it in this request, then these.
        const key = `${name};${options.path ?? '/'};${options.domain ?? ''}`
        write(name, '', { ...given.get(key), ...options, maxAge: undefined, expires: undefined })
        out.set(key, (out.get(key) as string) + '; Max-Age=0') // write() gave a string: '' isn't signed
        current.delete(name)
        verified.delete(name)
      },
    },
    ready,
    async apply(response, lost) {
      sent = true
      if (!out.size) return response
      // An upgrade keeps its socket only as itself (#2162): its cookies go on its own headers, when they can change
      if (isUpgrade(response)) {
        try {
          for (const header of out.values()) response.headers.append('set-cookie', await header)
        } catch {
          const err = new Error(`${new URL(request.url).pathname}: the cookies set while answering couldn't be written on its WebSocket upgrade, whose headers can't change`)
          console.error(`[clarusjs] ${err.message}`) // in the log too: report() says nothing without a handleError hook
          await lost?.(err)
        }
        return response
      }
      const headers = new Headers(response.headers) // a redirect's headers are immutable: copy them
      for (const header of out.values()) headers.append('set-cookie', await header)
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
    },
  }
}

/**
 * A static or client route's view of the request: built once for everyone, so a visitor's cookies and headers aren't
 * there to read. Using either throws, naming the route and the fix; the rest (the URL) is fine.
 */
function builtOnce(route: string, request: Request, page = new URL(request.url)): { request: Request; cookies: Cookies; url: URL } {
  const refuse = (what: string) => () => { throw new Error(`${route} reads ${what}, but static routes are built once for everyone: make it 'server' (routes in vite.config.ts)`) }
  const cookies: Cookies = { get: refuse('cookies'), getAll: refuse('cookies'), set: refuse('cookies'), delete: refuse('cookies') }
  const headers = new Proxy(request.headers, { get: refuse("the request's headers") })
  // Its URL without the query: a visitor's ?tab=2 would otherwise be built into the page everyone gets.
  const query = refuse('the query')
  const bare = () => page.origin + page.pathname + page.hash
  // request.url without the query and a clone() as guarded (#1940): in dev, what the build can't have stays out
  const proxied: Request = new Proxy(request, {
    get(target, key) {
      if (key === 'headers') return headers
      if (key === 'url') return bare()
      if (key === 'clone') return () => builtOnce(route, target.clone(), page).request
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  const url = new Proxy(page, {
    get(target, key) {
      if (key === 'search' || key === 'searchParams') return query()
      if (key === 'href') return bare()
      if (key === 'toString' || key === 'toJSON') return bare
      const value = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  return { request: proxied, cookies, url }
}

/** A body limit as given (a positive whole number of bytes), else undefined. */
const limitOf = (value: unknown): number | undefined => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined)
/** An endpoint file's own body limit: `export const config = { bodyLimit }` (#1609). */
const fileLimit = (mod: object): number | undefined => limitOf((mod as { config?: { bodyLimit?: unknown } }).config?.bodyLimit)

const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const
// Every method but these is a write, checked for another site: with fallback (#896) any method reaches a handler.
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS'])

/** The handler that answers `method`: its own, GET's for HEAD, then fallback. */
const handlerFor = (mod: EndpointModule, method: string): RequestHandler | undefined => {
  const m = method.toUpperCase()
  const own = (METHODS as readonly string[]).includes(m) ? mod[m as (typeof METHODS)[number]] : undefined
  return own ?? (m === 'HEAD' ? mod.GET : undefined) ?? (typeof mod.fallback === 'function' ? mod.fallback : undefined)
}

/**
 * An endpoint's answer: the method's handler (HEAD falls back to GET), then `fallback`, 405 with Allow for others, 403 for a write from
 * another site. Undefined when the module exports no handler at all (a helper file, not an endpoint).
 */
async function callEndpoint(file: string, mod: EndpointModule, context: GuardContext, options: { site?: SiteOptions; csrf?: { trustedOrigins?: string[] }; dev?: boolean; report(error: unknown, request: Request, locals: Locals): Promise<void> }): Promise<Response | undefined> {
  const exported = METHODS.filter((m) => typeof mod[m] === 'function')
  if (!exported.length && typeof mod.fallback !== 'function') return undefined
  const { request } = context
  const method = request.method.toUpperCase()
  const fn = handlerFor(mod, method)
  if (!fn) {
    // OPTIONS without a handler of its own (#1923): 204 with the endpoint's methods, as a page answers. CORS isn't
    // built in: an OPTIONS export (or a hook) answers a preflight.
    const allow = [...new Set([...exported.flatMap((m) => (m === 'GET' ? ['GET', 'HEAD'] : [m])), 'OPTIONS'])].sort().join(', ')
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow } })
    return new Response('Method Not Allowed', { status: 405, headers: { allow, 'content-type': 'text/plain; charset=utf-8' } })
  }
  // Refused before it's called (refusedWrite()), as its own trace step; checked again for a caller that didn't
  const refused = refusedWrite(file, mod, request, options)
  if (refused) return refused
  let response: unknown
  try {
    // A thrown Response (redirect(), error(): as other frameworks have them thrown) is the answer, as returned (#1939)
    response = await answered(() => fn(context))
  } catch (err) {
    // The adapter's body limit, passed while the endpoint read the body (no Content-Length to refuse it by): the
    // client's mistake, answered as defineHandler() answers it (#1608), not a server error.
    if ((err as Record<symbol, unknown> | null)?.[Symbol.for('clarusjs.body-limit')]) {
      return problem(413, 'Payload too large')
    }
    // The client gone (an upload abandoned halfway, its body read failing with it): no server error to hear (#2000)
    if (request.signal.aborted) return gone()
    await options.report(err, request, context.locals)
    if (options.dev) throw err
    return failure(`${file}: ${method} failed: ${(err as Error)?.message ?? err}`, err)
  }
  if (!(response instanceof Response)) {
    const message = `${file}: ${method} must return a Response (got ${response === null ? 'null' : typeof response})`
    await options.report(new Error(message), request, context.locals)
    if (options.dev) throw new Error(message)
    return failure(message)
  }
  // fail() (#1754): its mark is read by the server page that called it
  if (FAILED in response) return response
  if (method === 'HEAD') {
    // GET's body is never read: cancelled, so a stream behind it (an eventStream()'s source, its timer) stops.
    response.body?.cancel().catch(() => {})
    return new Response(null, { status: response.status, statusText: response.statusText, headers: response.headers })
  }
  return watched(response, `${file}: ${method}`, (err) => options.report(err, context.request, context.locals))
}

/**
 * `response` with its body watched (#1607): an error from the body's source after the headers went out can't change
 * the answer, which ends early; it's reported like any other, and logged. A client that leaves cancels the source: no
 * error. For an endpoint's answer, and a Response from a load() or handle() (#1941).
 */
function watched(response: Response, what: string, report: (err: unknown) => Promise<void>): Response {
  if (!response.body) return response
  const reader = response.body.getReader()
  let cancelled = false // set before the source is cancelled: a read it ends early is not a failure
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (cancelled) return
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (err) {
        if (cancelled) return
        console.error(`[clarusjs] ${what}: the response failed while it was sent`, err)
        await report(err)
        controller.error(err)
      }
    },
    cancel(reason) {
      cancelled = true
      return reader.cancel(reason)
    },
  })
  const out = new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
  // its marks kept (error()'s status, fail()'s values): clarusjs's own only. Node 22 and 24 keep a Response's state (its
  // body among it) under symbols of their own, which copied would give the new one the old one's locked body.
  for (const key of Object.getOwnPropertySymbols(response)) if (Symbol.keyFor(key)?.startsWith('clarusjs.')) Object.defineProperty(out, key, { value: (response as unknown as Record<symbol, unknown>)[key] })
  return out
}

/**
 * Whether a write comes from this site (CSRF): not marked cross-site by the browser, and its Origin (else its Referer's
 * origin) is the request's own or the configured site URL's (behind a proxy the request URL can differ). With neither
 * header, a write carrying cookies is refused (a browser acting for the visitor, unidentified); one without cookies
 * (a server or a script) has nothing of the visitor's to abuse, and is allowed.
 */
/**
 * 403 for a write from another site, when the endpoint has a handler for the method (one without answers 405 first);
 * undefined when the write may go on. In dev it says which write and why (#2121): nothing else in the output does.
 */
function refusedWrite(file: string, mod: EndpointModule, request: Request, options: { site?: SiteOptions; csrf?: { trustedOrigins?: string[] }; dev?: boolean }, anyMethod = false): Response | undefined {
  const method = request.method.toUpperCase()
  // A WebSocket upgrade is a GET a browser sends from any page, with the visitor's cookies and no CORS check: it's
  // checked as a write is (#2162), so another site can't reach the visitor's session through it
  const upgrade = request.headers.get('upgrade')?.toLowerCase() === 'websocket'
  // anyMethod (#2127 review): before around hooks, a write with no handler is refused too, not only after them (a 405)
  if ((SAFE.has(method) && !upgrade) || mod.csrf === false || (!anyMethod && !handlerFor(mod, method))) return undefined
  if (sameOrigin(request, options.site?.url, options.csrf?.trustedOrigins)) return undefined
  if (options.dev) {
    const why = request.headers.has('origin') || request.headers.has('referer') ? 'it came from another site' : 'it sent cookies with no Origin or Referer to tell where it came from'
    console.warn(`[clarusjs] ${method} ${new URL(request.url).pathname} (${file}) was refused as a cross-site ${upgrade ? 'WebSocket upgrade' : 'write'} (403): ${why}. A browser sends Origin; a script or curl sends Origin or Referer itself, or the endpoint opts out with export const csrf = false (https://clarusjs.com/reference/server#endpoints)`)
  }
  return new Response('Forbidden: cross-site request', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

function sameOrigin(request: Request, site?: string, trusted: string[] = []): boolean {
  // A browser says cross-site for another registrable domain: only csrf.trustedOrigins may write from there
  const cross = request.headers.get('sec-fetch-site') === 'cross-site'
  let origin = request.headers.get('origin')
  // Origin null: an opaque origin (a sandboxed frame, a data: page), which the browser never calls same-origin, or a page
  // of this site sent with Referrer-Policy: no-referrer (helmet's default), which it does (#1892). Sec-Fetch-Site is a
  // header no script can set; a browser that doesn't send it is refused, as before.
  if (origin === 'null') return request.headers.get('sec-fetch-site') === 'same-origin'
  if (!origin) {
    const referer = request.headers.get('referer')
    try { origin = referer ? new URL(referer).origin : null } catch { origin = null }
  }
  if (!origin) return !cross && !request.headers.has('cookie')
  const allowed: string[] = []
  if (!cross) {
    allowed.push(new URL(request.url).origin)
    if (site) try { allowed.push(new URL(site).origin) } catch {}
  }
  for (const t of trusted) try { allowed.push(new URL(t).origin) } catch {}
  if (allowed.includes(origin)) return true
  if (!cross) schemeHint(origin, new URL(request.url).origin)
  return false
}

let hinted = false
/**
 * Once per process: a refused write whose Origin differs from the request URL's only by http and https (#859·3) is
 * usually a proxy that ends HTTPS, so name the settings that give the server the site's address.
 */
function schemeHint(origin: string, own: string): void {
  if (hinted) return
  let a: URL
  try { a = new URL(origin) } catch { return }
  const b = new URL(own)
  if (a.hostname !== b.hostname || a.protocol === b.protocol || ![a, b].every((u) => /^https?:$/.test(u.protocol))) return
  hinted = true
  // The two origins as URL normalizes them (no header text is logged as sent)
  console.warn(`[clarusjs] a write from ${a.origin} to ${b.origin} was refused as cross-site: behind a proxy that ends HTTPS, set the site's address with ORIGIN (or clarusjs serve --origin) or site.url in the clarusjs plugin (https://clarusjs.com/guide/deploy)`)
}
