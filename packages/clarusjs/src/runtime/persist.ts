// clarusjs/persist (#836 P4): a store kept across page loads, in localStorage, sessionStorage or a cookie. Its own module,
// so a page without it pays nothing. A cookie is read by the server too: the page renders the stored value, no flash.
import { browser } from './env.ts'
import { effect, type Signal } from './signals.ts'

/**
 * `persist()`'s options.
 * @stability stable
 * @see https://clarusjs.com/reference/persist
 */
export type PersistOptions = {
  /** Where the value is kept: `'local'` (default, every tab, until cleared), `'session'` (this tab), or `'cookie'`
   * (sent with each request, so the server renders it; keep it small: a cookie holds about 4 KB). */
  storage?: 'local' | 'session' | 'cookie'
  /** The value's version: a value stored by another version is dropped (the store keeps its initial value). */
  version?: number
  /** With `'cookie'`: how long the cookie lasts, in seconds (default a year). */
  maxAge?: number
}

// What persist() writes: [version, value], as JSON. Anything else (another app's, a hand edit) is ignored.
const read = (raw: string | null | undefined, version: number): { v: unknown } | undefined => {
  try {
    const x = raw == null ? undefined : JSON.parse(raw)
    return Array.isArray(x) && x.length === 2 && x[0] === version ? { v: x[1] } : undefined
  } catch {}
}
/** The value of cookie `name` in a Cookie header (or document.cookie), decoded; undefined if missing or malformed. */
const cookie = (header: string | null | undefined, name: string) => {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=')
    if (part.slice(0, i).trim() === name) try { return decodeURIComponent(part.slice(i + 1).trim()) } catch { return }
  }
}

/**
 * Keep a store (a module-level `state()`) across page loads: restored when the module loads, written on each change,
 * set again when another tab changes it (`'local'`). With `storage: 'cookie'` the server renders the request's cookie
 * value, so a theme or a sidebar shows as it was left, without a flash. Values are JSON. Storage the browser blocks
 * (private mode, a sandboxed frame, a full quota) leaves the store working, unpersisted. Returns the store.
 * @example
 * ```ts
 * // src/stores/theme.ts
 * import { persist } from 'clarusjs/persist'
 * export const theme = persist(state<'light' | 'dark'>('light'), 'theme', { storage: 'cookie' })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/persist
 */
export function persist<T>(store: Signal<T>, key: string, options: PersistOptions = {}): Signal<T> {
  const { storage = 'local', version = 0 } = options
  const jar = storage === 'cookie'
  if (jar && !/^[\w!#$%&'*+.^`|~-]+$/.test(key)) throw new TypeError(`[clarusjs] persist(): "${key}" is not a cookie name`)
  if (!browser) {
    // The server's request scope seeds the store from the request's cookie (handler.ts): each request its own value.
    // shared(store) renders `initial` on the server: here, that request's cookie too, as the browser restores it.
    if (jar) {
      const seed = (h: string | null | undefined) => read(cookie(h, key), version)
      const base = (store as { __cl_start?: T }).__cl_start ?? store.initial // the starting value, never a request's (#1891)
      const g = globalThis as { __clScope?: { cookie?(): string | null | undefined } }
      ;(store as { __cl_seed?: typeof seed }).__cl_seed = seed
      Object.defineProperty(store, 'initial', { get: () => (seed(g.__clScope?.cookie?.()) ?? { v: base }).v, configurable: true })
    }
    return store
  }
  const initial = store.initial
  let area: Storage | undefined
  try { area = jar ? undefined : storage === 'session' ? sessionStorage : localStorage } catch {} // blocked: getter throws
  const load = () => { try { return jar ? cookie(document.cookie, key) : area?.getItem(key) } catch {} }
  const raw = load()
  const found = read(raw, version)
  if (found) store.set(found.v as T)
  else if (raw != null) try { jar ? (document.cookie = `${key}=; path=/; max-age=0`) : area?.removeItem(key) } catch {} // another version's: dropped
  // The text already in storage, not written again: first the restored (or initial) value, then another tab's change,
  // applied (or its removal). Text, not a flag, so the write is skipped also when the effect runs later (in a batch).
  // #1901: a value JSON can't hold (a BigInt, a cycle) stays the store's, unsaved, and development says why
  const dev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV
  const json = (v: unknown) => { try { return JSON.stringify([version, v]) } catch (x) { if (dev) console.warn(`[clarusjs] persist(): "${key}" isn't saved: ${(x as Error).message}`) } }
  let applied: string | undefined = json(store.get())
  effect(() => {
    const text = json(store.get())
    const echo = text === applied // a stale one (an event that changed nothing) is the current value: a change differs
    applied = undefined
    if (echo || text === undefined) return
    try {
      if (!jar) area?.setItem(key, text)
      else {
        const c = `${key}=${encodeURIComponent(text)}`
        // #1902: a browser drops a cookie over 4 KB without a word
        if (dev && c.length > 4096) console.warn(`[clarusjs] persist(): the "${key}" cookie is ${c.length} bytes, over the 4096 a browser keeps: it isn't saved`)
        document.cookie = `${c}; path=/; max-age=${options.maxAge ?? 31_536_000}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`
      }
    } catch {}
  })
  if (area) addEventListener('storage', (e) => {
    // A key of null: the other tab cleared the storage
    if ((e.key === key || e.key === null) && e.storageArea === area) {
      // #1902: only a removed key resets; a value this tab can't read (another version after a deploy, a hand edit) is
      // ignored, so two tabs on different versions don't keep resetting each other
      const found = e.newValue == null ? { v: initial } : read(e.newValue, version)
      if (!found) return
      applied = json(found.v)
      store.set(found.v as T)
    }
  })
  return store
}
