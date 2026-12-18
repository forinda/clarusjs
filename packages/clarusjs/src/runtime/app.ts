// The browser app (experimental): values plugins provide to the browser (ctx.provide.browser), each made on first
// read and kept for the page. The clarusjs plugin fills it when it serves this module: in the browser, with each
// plugin's makers; on the server, with a prototype that names a read as a browser value.

/**
 * Values plugins provide to the browser: `import { app } from 'clarusjs/runtime'`. Read them where browser code runs
 * (an event handler, an effect); the server render reading one is an error. A plugin types what it adds:
 * `declare module 'clarusjs/runtime' { interface App { analytics: Analytics } }`.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#provide
 */
export interface App {}

/**
 * A browser maker module's default export: each key's maker, run on first read of `app.<key>` in the browser, with
 * `env` (the build's `import.meta.env`, as Vite gives it).
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#provide
 */
export type BrowserMakers = Record<string, (context: { env: BrowserEnv }) => unknown>
/** `import.meta.env` as Vite gives it: `MODE` and `BASE_URL` strings, `DEV`, `PROD` and `SSR` booleans, then the `VITE_` variables. */
type BrowserEnv = Record<string, string | boolean> & { MODE: string; BASE_URL: string; DEV: boolean; PROD: boolean; SSR: boolean }

/**
 * The values plugins provide to the browser, each made on first read and kept for the page.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#provide
 * @example
 * const buy = () => app.analytics.track('buy')
 */
export const app: App = {} as App

/** @internal Each plugin's browser makers on `target`, made on first read with `env` (the VITE_ variables). */
export function fillApp(target: object, list: [owner: string, makers: BrowserMakers][], env: Record<string, string | boolean>): void {
  const by: Record<string, string> = Object.create(null)
  for (const [owner, makers] of list) for (const key in makers) {
    if (by[key]) throw new Error(`clarusjs: ${by[key]} and ${owner} both provide app.${key}`)
    by[key] = owner
    // Made on first read and kept; a maker that throws or rejects names its plugin and key, and is made again next read.
    let made = false
    let value: unknown
    const named = (e: unknown) => new Error(`${owner}: app.${key}: ${(e as Error)?.message ?? e}`, { cause: e })
    Object.defineProperty(target, key, { get() {
      if (!made) {
        try { value = makers[key]!({ env: env as BrowserEnv }) } catch (e) { throw named(e) }
        made = true
        // A rejected promise isn't kept either: the next read makes it again.
        if (value instanceof Promise) value = value.catch((e) => { made = false; throw named(e) })
      }
      return value
    } })
  }
}
