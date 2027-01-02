// waitUntil() (#2162): work that goes on after the answer is sent, kept alive as each host allows.
import type { Locals, Platform } from './handler.ts'
import { currentLocals } from './provide.ts'

type Keeper = { waitUntil?(promise: Promise<unknown>): void }
// once: the route whose load() runs now, when it's built once (#2231)
type Host = { platform?: Platform; report(error: unknown): Promise<void>; once?: string }
// On globalThis: clarusjs/server may be loaded twice (the app's import and the server entry's): the copy an endpoint
// calls finds what the handler's copy set, and clarusjs serve waits for all of it.
const g = globalThis as { __clWork?: Set<Promise<void>>; __clHosts?: WeakMap<Locals, Host>; __clWorkFailed?: unknown[] }
/** @internal Each request's platform and error reporter, set by the handler as it starts answering. */
export const hosts = (g.__clHosts ??= new WeakMap())
const work = (g.__clWork ??= new Set())
const VERCEL = Symbol.for('@vercel/request-context') // what @vercel/functions' waitUntil reads

/**
 * Keeps `promise` going after the answer is sent, instead of holding the answer for it: an email after a sign-up, a
 * cache to warm. The host is told to wait for it (Cloudflare's `ctx.waitUntil()`, Netlify's `context.waitUntil()`,
 * Vercel's), and `clarusjs serve` waits for it before it exits. A failure goes to `handleError()` and the log: it can't
 * change the answer. Best effort, within the host's time limit: work that must happen belongs in a queue.
 * @stability experimental
 * @see https://clarusjs.com/guide/background-work
 * @example
 * // the answer goes out at once; the log line is sent meanwhile
 * waitUntil(fetch('https://logs.example.com/events', { method: 'POST', body: 'signed up' }))
 */
export function waitUntil(promise: Promise<unknown>): void {
  if (typeof (promise as { then?: unknown } | null)?.then !== 'function') throw new TypeError(`waitUntil(): a Promise, not ${promise === null ? 'null' : typeof promise}`)
  const locals = currentLocals()
  const host = locals && hosts.get(locals)
  if (host?.once) throw new Error(`${host.once} calls waitUntil(), but static and client routes are built once: the work would run once, at build, never per visit. Make it 'server' (routes in vite.config.ts), or do the work in the build`)
  const kept: Promise<void> = Promise.resolve(promise)
    .then(() => {}, async (err) => {
      console.error('[clarusjs] waitUntil(): the work failed', err)
      g.__clWorkFailed?.push(err) // kept only for clarusjs/testing's waitUntilSettled() (#2203): it sets the list
      await host?.report(err)
    })
    .finally(() => work.delete(kept))
  work.add(kept)
  const platform = host?.platform as { ctx?: Keeper; context?: Keeper } | undefined
  const keeper = platform?.ctx?.waitUntil ? platform.ctx : platform?.context?.waitUntil ? platform.context : (globalThis as { [VERCEL]?: { get?(): Keeper } })[VERCEL]?.get?.()
  keeper?.waitUntil?.(kept) // called on its object: Cloudflare's refuses a detached call
}

/** @internal Resolves once every waitUntil() work of this process has ended, those begun meanwhile included. */
export async function settled(): Promise<void> {
  while (work.size) await Promise.all(work)
}
