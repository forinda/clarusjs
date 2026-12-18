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
 * The values plugins provide to the browser, each made on first read and kept for the page.
 * @stability experimental
 * @see https://clarusjs.com/reference/plugins#provide
 * @example
 * const buy = () => app.analytics.track('buy')
 */
export const app: App = {}

/** @internal Each plugin's browser makers on `target`, made on first read with `env` (the VITE_ variables). */
export function fillApp(target: object, list: [owner: string, makers: Record<string, (context: { env: Record<string, string> }) => unknown>][], env: Record<string, string>): void {
  const by: Record<string, string> = {}
  for (const [owner, makers] of list) for (const key in makers) {
    if (by[key]) throw new Error(`clarusjs: ${by[key]} and ${owner} both provide app.${key}`)
    by[key] = owner
    let made = false
    let value: unknown
    Object.defineProperty(target, key, { get: () => (made ? value : ((made = true), (value = makers[key]!({ env })))) })
  }
}
