// Values plugins provide (ctx.provide): the server app, made once per process, and each request's locals, made per
// request. Each maker module maps keys to makers, so every key is known (and checked for clashes) before anything runs,
// and a value is made only when something reads it, then kept.
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Cookies, Locals, Platform } from './handler.ts'

/**
 * Values plugins provide to the whole server, made once on first read: `import { app } from 'clarusjs/server'`.
 * A plugin types what it adds: `declare module 'clarusjs/server' { interface App { db: Pool } }`.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#provide
 */
export interface App {}

type Env = Record<string, any> // process.env, with the env contracts' parsed values (numbers, booleans) over it
/**
 * A server maker module's default export: each key's maker, run on first read of `app.<key>`.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#provide
 */
export type ServerMakers = Record<string, (context: { env: Env; mode: string }) => unknown>
/**
 * A request maker module's default export: each key's maker, run on first read of `useLocals().<key>` in a request.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#provide
 */
export type RequestMakers = Record<string, (context: { request: Request; cookies: Cookies; app: App; platform?: Platform; env: Env }) => unknown>
/** @internal What the generated server entry passes createHandler: each plugin's makers, in setup order. */
export type Providers = { server?: [owner: string, makers: ServerMakers][]; request?: [owner: string, makers: RequestMakers][] }

// On globalThis: clarusjs/server may be loaded twice (the app's import and the server entry's), and both see one app.
const g = globalThis as { __clApp?: App; __clAppKeys?: Set<string>; __clLocals?: AsyncLocalStorage<Locals> }
/**
 * The values plugins provide to the whole server, each made on first read and kept for the process.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#provide
 * @example
 * const { rows } = await app.db.query('select 1')
 */
export const app: App = (g.__clApp ??= {} as App)
const current = (g.__clLocals ??= new AsyncLocalStorage<Locals>())
/** @internal Runs `fn` outside any request (a module's top-level code): useLocals() there throws. */
export const outsideRequest = <T>(fn: () => T): T => current.exit(fn)

/**
 * This request's locals, anywhere on the server while it runs (a helper module, a component's script): what
 * `handle()` set, and the values plugins provide. The same object `load()`, guards and `handle()` get as `locals`.
 * @stability stable
 * @see https://clarusjs.com/reference/plugins#provide
 * @example
 * const { supabase } = useLocals()
 */
export function useLocals(): Locals {
  const locals = current.getStore()
  if (!locals) throw new Error('clarusjs: useLocals() was called outside a request')
  return locals
}

// ponytail: a Response body pulled after the endpoint returned (a ReadableStream's pull()) runs outside the request,
// where useLocals() throws; read what it needs before returning. AsyncLocalStorage.snapshot() around reads if asked.
/** @internal The current request's locals; undefined outside a request. */
export const currentLocals = (): Locals | undefined => current.getStore()
/** @internal Runs `fn` with `locals` as the current request's. */
export const withLocals = <T>(locals: Locals, fn: () => T): T => current.run(locals, fn)

// Each key once across plugins: a second claim names both. Also run by clarusjs check (src/cli/project.ts).
/** @internal */
export function owners<M>(point: string, list: [string, Record<string, M>][] = []): [string, string, M][] {
  const by = new Map<string, string>()
  return list.flatMap(([owner, makers]) => Object.entries(makers).map(([key, make]): [string, string, M] => {
    const first = by.get(key)
    if (first !== undefined) throw new Error(first === owner ? `clarusjs: ${owner} provides ${point}.${key} twice` : `clarusjs: ${first} and ${owner} both provide ${point}.${key}`)
    by.set(key, owner)
    return [owner, key, make]
  }))
}

// A getter that makes the value on first read and keeps it; a maker that throws, or whose promise rejects, is made
// again on the next read (a database down at start-up doesn't stay down for the process). Not enumerable, so
// Object.keys(locals) is what handle() set; a set (handle() assigning the key) makes it an ordinary key.
function lazy(target: object, owner: string, point: string, key: string, make: () => unknown): void {
  const named = (e: unknown) => new Error(`${owner}: ${point}.${key}: ${(e as Error)?.message ?? e}`, { cause: e })
  let made = false
  let value: unknown
  Object.defineProperty(target, key, {
    configurable: true,
    get() {
      if (!made) {
        try { value = make() } catch (e) { throw named(e) }
        made = true
        if (value instanceof Promise) value = value.catch((e) => { made = false; throw named(e) })
      }
      return value
    },
    set(v) { Object.defineProperty(target, key, { value: v, writable: true, enumerable: true, configurable: true }) },
  })
}

/** @internal The handler's makers: app's set up now (a later handler's replace them), locals' per request. */
export function providers(list: Providers | undefined, mode: string, parsed: Record<string, unknown> = {}): (locals: Locals, context: Omit<Parameters<RequestMakers[string]>[0], 'app' | 'env'>) => void {
  // Live: a value the host sets after start is still seen; the env contracts' parsed values over the raw strings.
  const env: Env = new Proxy(globalThis.process?.env ?? {}, { get: (raw, k) => (typeof k === 'string' && k in parsed ? parsed[k] : Reflect.get(raw, k)) })
  // A later handler (a dev reload) replaces the app values an earlier one provided, keys it no longer has included.
  // ponytail: one app per process, so two roots served by one process share it; and a replaced value isn't closed
  // (a dev reload leaves the old pool to the garbage collector). A per-handler app and a dispose() if either bites.
  const server = owners('app', list?.server)
  for (const key of (g.__clAppKeys ??= new Set())) delete (app as object as Record<string, unknown>)[key]
  g.__clAppKeys = new Set(server.map(([, key]) => key))
  for (const [owner, key, make] of server) lazy(app, owner, 'app', key, () => make({ env, mode }))
  const request = owners('locals', list?.request)
  return (locals, context) => { for (const [owner, key, make] of request) lazy(locals, owner, 'locals', key, () => make({ ...context, app, env })) }
}
