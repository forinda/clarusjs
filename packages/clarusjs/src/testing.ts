// clarusjs/testing (#893 P2): a component's server HTML in the document, its islands attached by the page's own loader
// (nested islands, [(x)] and events between them wired as on a page), and what it sends its parent recorded. Tests
// only, in a DOM environment (happy-dom or jsdom): no browser bundle imports it, and it adds no dependency.
// callLoad(), callEndpoint() and callGuard() (#2152): a route's module through the server's own handler, in Node too.
import { attachAll } from './runtime/loader.ts'
import { createHandler, type Locals, type Platform } from './server/handler.ts'
import { app as appValues, type App } from './server/provide.ts'
import { settled } from './server/wait-until.ts'
import { cache } from './fetch/entries.ts'

/**
 * A component's server side, as `import * as x from './x.tscl?render'` gives it in a DOM-environment test.
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export type Renderable = { render(props?: object, slots?: object, options?: object): string | Promise<string> }
// The props a component's render takes (#2199): a wrong or unknown one is a type error
type PropsOf<C> = C extends { render(props?: infer P, ...rest: any[]): unknown } ? (unknown extends P ? object : NonNullable<P>) : object

/**
 * `render()`'s options.
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export type RenderOptions<P extends object = object> = {
  /** The component's props, typed by its render. */
  props?: P
  /** Slot names to HTML (`default` for `<slot />`), or to a function of the row's data for a slot in a `@for`. */
  slots?: { [name: string]: string | ((data: any) => string) }
  /** What the tag would add to the component's root: `{ class: 'wide' }`. */
  options?: { class?: string }
  /**
   * Attach the islands (default `true`, all at once): `false` leaves the server HTML as it is, as before the browser
   * runs it; `'modes'` keeps each island's attach mode, so `attach="interaction"` waits for its first use and
   * `"idle"` for the page to be idle, as on a page (#2197). `attach()` forces the ones still waiting.
   */
  attach?: boolean | 'modes'
}

/**
 * A component rendered by `render()`.
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export type Rendered<P extends object = object> = {
  /** The element holding the server HTML, in `document.body`: query it as the visitor would see it. */
  container: HTMLElement
  /** The component's own island (a top-level `<cl-island>`), or `null` for a component with no browser code, even with islands inside. */
  island: Element | null
  /** The values the islands sent with `emit()`, by event name, oldest first: `{ rate: [3, 1] }`. */
  emitted(): Record<string, unknown[]>
  /** The values the islands wrote to their models (`defModel()`), by model name, oldest first: `{ value: [3, 1] }`. */
  models(): Record<string, unknown[]>
  /**
   * Render the component with new props and give them to its island, state kept, as a parent re-rendering it would;
   * a component with no island, or none attached (`attach: false`), gets its new markup. New `slots` replace the ones
   * it was rendered with; without them those stay. Slots go into the markup: an attached island keeps what it shows.
   */
  rerender(props: P, slots?: RenderOptions['slots']): Promise<void>
  /**
   * Attach `island`, or every island still waiting, now: with `attach: 'modes'`, one whose mode hasn't come (an
   * `attach="visible"` one, as happy-dom never reports an element in view). It's replaced by a copy to attach, so
   * query elements inside it again afterwards.
   */
  attach(island?: Element): Promise<void>
  /** Remove the HTML and stop its islands: their effects and listeners are released. */
  unmount(): void
}

const mounted = new Set<() => void>()

// A component's server render, as the server runs it (#2185): marked as rendering HTML (the counter an island raises
// while it renders a child), so a resource() it makes shows its loading state and fetches nothing, and none is left
// running. Until its promise settles: children after an @await are rendered then.
async function serverRender(fn: () => string | Promise<string>): Promise<string> {
  const g = globalThis as { __clRender?: number }
  g.__clRender = (g.__clRender ?? 0) + 1
  try { return await fn() } finally { g.__clRender!-- }
}

/**
 * Renders a component as a page would: its server HTML goes in the document, and the page's island loader attaches
 * every island in it, nested ones included, right away (whatever their `attach` mode). Import the component's server
 * side, `x.tscl?render`. Rejects when an island fails to load or attach (the loader logs why).
 * @example
 * ```ts
 * // @vitest-environment happy-dom
 * import { afterEach, expect, test } from 'vitest'
 * import { render, cleanup } from 'clarusjs/testing'
 * import * as counter from './counter.tscl?render'
 * afterEach(cleanup)
 *
 * test('counts', async () => {
 *   const { container } = await render(counter, { props: { start: 2 } })
 *   container.querySelector('button')!.click()
 *   expect(container.textContent).toContain('Clicked 3 times')
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export async function render<C extends Renderable>(component: C, { props = {} as PropsOf<C>, slots, options, attach = true }: RenderOptions<PropsOf<C>> = {}): Promise<Rendered<PropsOf<C>>> {
  // The two common mistakes, said as what to do (#2204)
  if (typeof document === 'undefined') throw new Error("clarusjs/testing: render() needs a DOM: put // @vitest-environment happy-dom on the test file's first line")
  if (typeof component?.render !== 'function') throw new Error("clarusjs/testing: render() takes a component's server side: import * as x from './x.tscl?render' (a plain x.tscl import is its browser side in a DOM test)")
  // happy-dom has no getAnimations (#2186): @transition reads it; none run there
  ;(document as { getAnimations?: () => Animation[] }).getAnimations ??= () => []
  const container = document.createElement('div')
  container.innerHTML = await serverRender(() => component.render(props, slots, options))
  document.body.append(container)
  // What the islands send their parent bubbles up to here: recorded by name, before anything attaches
  // (by names with no prototype: an event named toString or constructor is recorded as any other, #1872 review)
  const sent: Record<'cl:event' | 'cl:model', Record<string, unknown[]>> = { 'cl:event': Object.create(null), 'cl:model': Object.create(null) }
  for (const type of ['cl:event', 'cl:model'] as const) {
    container.addEventListener(type, (e) => {
      const { name, value } = (e as CustomEvent<{ name: string; value: unknown }>).detail
      ;(sent[type][name] ??= []).push(value)
    })
  }
  // Each island module by its src, as the page loads it: in Vitest, a root-relative URL resolves from the project
  // All at once, or (#2197) each as its mode says, by the loader's own schedule
  if (attach === true) for (const el of container.querySelectorAll('cl-island[a]')) el.removeAttribute('a')
  const load = (src: string) => import(/* @vite-ignore */ src)
  if (attach === 'modes') await attachAll(container, load)
  else if (attach) {
    await attachAll(container, load)
    // An island that failed to load or attach fails the render (#1872 review), not a test that passes unwired: the
    // loader logged why
    const failed = [...container.querySelectorAll('cl-island:not([data-cl-ready])')].map((e) => e.getAttribute('c'))
    if (failed.length) {
      container.remove()
      throw new Error(`render(): island ${failed.map((c) => `"${c}"`).join(', ')} did not attach (see the error logged above)`)
    }
  }
  // The component's own island: a top-level one, not an island inside a component that has none (#1872 review)
  const own = () => [...container.children].find((e) => e.localName == 'cl-island') ?? null
  let island = own()
  let shown = slots
  const unmount = () => {
    mounted.delete(unmount)
    container.remove()
    // The loader's sweep: islands no longer in the document stop (it runs before anything else in attachAll)
    void attachAll(document.createDocumentFragment())
  }
  mounted.add(unmount)
  return {
    container,
    get island() { return island },
    emitted: () => structuredClone(sent['cl:event']),
    models: () => structuredClone(sent['cl:model']),
    async rerender(next, nextSlots) {
      if (nextSlots) shown = nextSlots
      const fresh = document.createElement('div')
      fresh.innerHTML = await serverRender(() => component.render(next, shown, options))
      const update = (globalThis as { __clUpdate?: (el: Element, next: Element) => boolean }).__clUpdate
      const to = [...fresh.children].find((e) => e.localName == 'cl-island')
      // An attached island takes its new props, state kept. A component with no island of its own has no state to
      // keep (#1872 review), nor one left unattached (#2205): its new markup goes in
      if (attach && island && to) update?.(island, to)
      else {
        container.replaceChildren(...fresh.childNodes)
        island = own()
        if (attach) await attachAll(container, (src) => import(/* @vite-ignore */ src))
      }
    },
    async attach(target) {
      // The loader has scheduled a waiting island already: a copy without its mode is a new one to it, attached now
      for (const el of target ? [target] : container.querySelectorAll('cl-island:not([data-cl-ready])')) {
        if (el.hasAttribute('data-cl-ready') || !el.isConnected) continue
        const copy = el.cloneNode(true) as Element
        copy.removeAttribute('a')
        el.replaceWith(copy)
      }
      await attachAll(container, load)
      island = own()
    },
    unmount,
  }
}

/**
 * Unmounts everything `render()` mounted and empties `clarusjs/fetch`'s keyed cache: call it after each test
 * (`afterEach(cleanup)`), so tests don't leak into each other. Stores keep their values: reset them in a `beforeEach`.
 * @example
 * ```ts
 * import { afterEach } from 'vitest'
 * import { cleanup } from 'clarusjs/testing'
 * afterEach(cleanup)
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export function cleanup(): void {
  for (const unmount of [...mounted]) unmount()
  // clarusjs/fetch's keyed cache (#2198): the next test fetches with its own stubs. Its requests stop, its timers too.
  for (const e of cache.values()) { e.ac?.abort(); clearTimeout(e.drop) }
  cache.clear()
}

/**
 * HTML without what clarusjs adds for the browser: hole and block markers, `<cl-island>` wrappers, `data-cl-*`
 * attributes and `cl-c-` scope classes. For snapshots that only change when the markup a visitor sees does.
 * @example
 * ```ts
 * import { expect } from 'vitest'
 * import { render, strip } from 'clarusjs/testing'
 * import * as counter from './counter.tscl?render'
 * const { container } = await render(counter, { props: { start: 4 }, attach: false })
 * expect(strip(container.innerHTML)).toBe('<button class="counter">Clicked 4 times</button>')
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-islands-in-vitest
 */
export function strip(html: string): string {
  // Attributes and classes in tags only (#1872 review): text that reads like one stays
  return html
    .replace(/<!--[[\]][^>]*?-->/g, '')
    .replace(/<\/?cl-island\b[^>]*>/g, '')
    .replace(/<[a-z][^>]*>/gi, (tag) => tag
      .replace(/ data-cl-[\w-]+(?:="[^"]*")?/g, '')
      .replace(/(\sclass="[^"]*)/g, (attr) => attr.replace(/\s*\bcl-c-[\w-]+/g, '').replace(/class="\s+/, 'class="'))
      .replace(/ class=""/g, ''))
}

/**
 * What `callLoad()`, `callEndpoint()` and `callGuard()` send (#2152): the route (as its file names it:
 * `/workspace/[workspaceId]/services`; a catch-all's param keeps its slashes) and its params, or the `url` itself,
 * with the query (the route is then its path). For a write, the Origin is the url's own unless `headers` name one, as a form on the page sends it; a `body` that's a
 * plain object or array is sent as JSON.
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-routes
 */
export type RouteCall = {
  route?: string
  params?: Record<string, string>
  url?: string
  method?: string
  headers?: HeadersInit
  cookies?: Record<string, string>
  /** What `handle()` would put there (the signed-in user). What the call adds to it is copied back. */
  locals?: Partial<Locals> & Record<string, unknown>
  body?: BodyInit | object | null
  /**
   * Becomes the request's `signal` (#2174): abort it to end what the call opened, an event stream, as a visitor
   * leaving the page does on the server.
   */
  signal?: AbortSignal
  /** What the host passes the handler (#2202): an adapter's `platform`, such as Cloudflare's `{ env, ctx }`. */
  platform?: Partial<Platform> & Record<string, unknown>
  /** Values plugins provide on `app` (`app.db`), for this call only: the ones there before come back after it. */
  app?: Partial<App> & Record<string, unknown>
}

const ORIGIN = 'http://localhost'
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const
// The route's file, as the page folder holds it: /x/[id] is src/pages/x/[id]; / is src/pages/index.
const fileOf = (route: string) => `/src/pages${route.replace(/\/$/, '') || '/index'}`

// The route filled in with its params, segment by segment: a catch-all's value keeps its slashes (each part encoded),
// an optional catch-all left out drops its segment.
function pathOf(route: string, params: Record<string, string> = {}): string {
  const need = (key: string) => {
    const value = params[key]
    if (value === undefined) throw new Error(`clarusjs/testing: ${route} needs params.${key} (or the url itself)`)
    return value
  }
  const parts = route.split('/').flatMap((seg) => {
    const rest = /^\[(\[)?\.\.\.([^\]]+)\]\]?$/.exec(seg)
    if (rest) {
      const value = rest[1] && params[rest[2]!] === undefined ? '' : need(rest[2]!)
      return value ? [value.split('/').map(encodeURIComponent).join('/')] : []
    }
    return [seg.replace(/\[([^\]]+)\]/g, (_, key: string) => encodeURIComponent(need(key)))]
  })
  return parts.join('/') || '/'
}

// One request through the server's own handler, for the one module: no build, the test's own import. handle()
// puts the given locals in and copies them back once the answer is made, whatever answered.
async function through(kind: 'load' | 'endpoint' | 'guard', mod: object, call: RouteCall): Promise<Response> {
  const url = new URL(call.url ?? pathOf(call.route ?? '/', call.params), ORIGIN)
  const file = fileOf(call.route ?? url.pathname)
  const method = (call.method ?? 'GET').toUpperCase()
  const headers = new Headers(call.headers)
  const cookies = Object.entries(call.cookies ?? {}).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  if (cookies) headers.set('cookie', headers.has('cookie') ? `${headers.get('cookie')}; ${cookies}` : cookies)
  if (method !== 'GET' && method !== 'HEAD' && !headers.has('origin')) headers.set('origin', url.origin)
  let body = call.body as BodyInit | null | undefined
  const plain = body !== null && typeof body === 'object' && (Array.isArray(body) || Object.getPrototypeOf(body) === Object.prototype)
  if (plain) {
    body = JSON.stringify(call.body)
    if (!headers.has('content-type')) headers.set('content-type', 'application/json')
  }
  // A guard's folder gets an endpoint that takes every method, so the guard runs for each (a page answers OPTIONS
  // and a method it lacks before its guards); reaching it means the guard let the request through.
  const reached = Object.fromEntries(METHODS.map((m) => [m, () => new Response(null, { status: 204, headers: { 'x-clarusjs-through': '1' } })]))
  const handler = createHandler(kind === 'load' ? { [`${file}.tscl`]: async () => ({ render: () => '' }) } : {}, {
    modes: { '/*': 'server' },
    dev: true,
    data: kind === 'load' ? { [`${file}.load.ts`]: async () => mod as never } : {},
    endpoints: { [`${file}.ts`]: async () => (kind === 'endpoint' ? mod : reached) as never },
    guards: kind === 'guard' ? { [`${file.replace(/\/[^/]*$/, '')}/+guard.ts`]: async () => mod as never } : {},
    hooks: {
      handle: async ({ locals, resolve }) => {
        Object.assign(locals, call.locals)
        try { return await resolve() } finally { if (call.locals) Object.assign(call.locals, locals) }
      },
    },
  })
  const request = new Request(url, { method, headers, ...(call.signal ? { signal: call.signal } : {}), ...(body != null && method !== 'GET' && method !== 'HEAD' ? { body } : {}) })
  // This call's app values (#2202), over what was there, put back once it has answered
  const target = appValues as Record<string, unknown>
  const before = Object.keys(call.app ?? {}).map((key) => [key, Object.getOwnPropertyDescriptor(target, key)] as const)
  for (const [key, value] of Object.entries(call.app ?? {})) Object.defineProperty(target, key, { value, writable: true, enumerable: true, configurable: true })
  try { return await handler.fetch(request, call.platform as Platform | undefined) } finally {
    for (const [key, had] of before) { if (had) Object.defineProperty(target, key, had); else delete target[key] }
  }
}

/**
 * Calls a page's `load()` (its `.load.ts` module, as the test imports it) as the server does, with the route's params,
 * the cookies, `handle()`'s locals and `status()` / `cache()`: `data`, what it returned (undefined when it answered
 * with a Response, such as `redirect()`), `status`, and the server's `response` (its headers: Set-Cookie, Cache-Control).
 * A load() that throws rejects. No build: `vi.mock()` reaches what the module imports.
 * @example
 * import { callLoad } from 'clarusjs/testing'
 * import type { LoadContext } from 'clarusjs/server'
 * // in a test: the page's .load.ts module, imported (import * as page from './[id].load.ts')
 * const page = { load: ({ params }: LoadContext<{ id: string }>) => ({ id: params.id }) }
 * const { data, status } = await callLoad(page, { route: '/users/[id]', params: { id: '42' } })
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-routes
 */
export async function callLoad<M extends object>(mod: M, call: RouteCall = {}): Promise<{ data: (M extends { load(context: any): infer R } ? Exclude<Awaited<R>, Response> : never) | undefined; status: number; response: Response }> {
  let data: unknown
  const load = (mod as { load?(context: unknown): unknown }).load
  const page = typeof load === 'function'
    ? { ...mod, load: async (context: unknown) => { const loaded = await load.call(mod, context); data = loaded instanceof Response ? undefined : loaded; return loaded } }
    : mod
  const response = await through('load', page, call)
  return { data: data as never, status: response.status, response }
}

/**
 * Calls an endpoint module (`GET`, `POST`…, as the test imports it) as the server does: its schemas, the write check
 * on another site's request, 405 for a method it doesn't have. Gives its Response. No build.
 * @example
 * import { callEndpoint } from 'clarusjs/testing'
 * // in a test: the endpoint module, imported (import * as api from './move.ts')
 * const api = { POST: async ({ request }: { request: Request }) => Response.json(await request.json()) }
 * const res = await callEndpoint(api, { route: '/bookings/[id]/move', params: { id: '42' }, method: 'POST', body: { to: 'monday' } })
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-routes
 */
export async function callEndpoint(mod: object, call: RouteCall = {}): Promise<Response> {
  return through('endpoint', mod, call)
}

/**
 * Calls a `+guard.ts` module as the server does, for a page in its folder (`route`): its Response when it refuses,
 * undefined when it lets the request through. What it put in `locals` is copied back to the `locals` given. No build.
 * @example
 * import { callGuard } from 'clarusjs/testing'
 * import { error } from 'clarusjs/server'
 * // in a test: the folder's +guard.ts module, imported (import * as guard from './+guard.ts')
 * const guard = { guard: ({ locals }: { locals: { user?: string } }) => (locals.user ? undefined : error(403)) }
 * const refused = await callGuard(guard, { route: '/admin/users' }) // the 403 Response
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-routes
 */
export async function callGuard(mod: object, call: RouteCall = {}): Promise<Response | undefined> {
  const response = await through('guard', mod, call)
  return response.headers.get('x-clarusjs-through') ? undefined : response
}

const failed = ((globalThis as { __clWorkFailed?: unknown[] }).__clWorkFailed ??= [])

/**
 * Resolves once the work handed to `waitUntil()` has ended (#2203), work it started meanwhile included, and rejects
 * with what failed since the last call: the error itself, or an `AggregateError` of several. `callEndpoint()` and the
 * other calls answer before that work ends, as the server does.
 * @example
 * ```ts
 * import { expect, test } from 'vitest'
 * import { callEndpoint, waitUntilSettled } from 'clarusjs/testing'
 * import * as signup from './signup.ts'
 * test('sends the welcome mail', async () => {
 *   await callEndpoint(signup, { method: 'POST', body: { email: 'ada@example.com' } })
 *   await waitUntilSettled()
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/testing#test-routes
 */
export async function waitUntilSettled(): Promise<void> {
  await settled()
  const errors = failed.splice(0)
  if (errors.length === 1) throw errors[0]
  if (errors.length) throw new AggregateError(errors, `waitUntil(): ${errors.length} pieces of work failed`)
}

/**
 * Registers the app's views, as a built server does when it loads, so code that renders one by name
 * (`render('emails/welcome')` from `clarusjs/views`) runs in a test (#2194). Vitest loads them through the clarusjs
 * plugin in its Vite config; a second call does nothing more. To test one view by itself, import it instead:
 * `render(await import('./welcome.tscl?render'))`.
 * @example
 * ```ts
 * import { expect, test } from 'vitest'
 * import { loadViews } from 'clarusjs/testing'
 * import { sendWelcome } from '../src/lib/mail.ts'
 * test('the welcome mail greets by name', async () => {
 *   await loadViews()
 *   expect((await sendWelcome('Ada')).html).toContain('Ada')
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/testing#views
 */
export async function loadViews(): Promise<void> {
  const views = 'virtual:clarusjs/views' // the module the server entry imports; a string, so tsc doesn't look for it
  await import(/* @vite-ignore */ views)
}
