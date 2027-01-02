// Moving between pages from islands: `import { navigate, back, currentUrl } from 'clarusjs/navigation'`.
// Navigations go through the Navigation API, so the page's navigator (fragments or the client router) takes them
// over exactly like a link click; without it they are normal page loads. Island scripts also run on the server,
// where this does nothing.
import { batch, effect, onDispose, state, type Signal } from './signals.ts'
import { underBase } from './attrs.ts'
import { fillRoute, sitePrefix } from './route-path.ts'
export { sitePrefix }
// from a file of its own, with no DOM type: server entry points reach this module's declarations (#2251)
import type { Transition } from './transition.ts'

export type { Transition }

type Navigation = EventTarget & {
  navigate(url: string, options: { history: 'auto' | 'replace'; state?: unknown; info?: unknown }): { finished: Promise<unknown> }
  currentEntry?: { getState(): unknown } | null
}
const navigation = (globalThis as { navigation?: Navigation }).navigation
const browser = typeof document !== 'undefined'

/**
 * The current page's URL, as a store: `let here = shared(currentUrl)` in an island's script. `null` on the server
 * (what the server renders), so pass the page's path as a prop when the server HTML needs it.
 * @example
 * ```tscl
 * <script>
 *   import { currentUrl } from 'clarusjs/navigation'
 *   let here = shared(currentUrl)
 * </script>
 * <a href="/guide" [class]="here?.pathname === '/guide' ? 'active' : ''">Guide</a>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#currenturl
 * @see https://clarusjs.com/guide/fragment-navigation
 */
export const currentUrl: Signal<URL | null> = state(browser ? new URL(location.href) : null)
if (browser) {
  const update = () => currentUrl.set(new URL(location.href))
  // currententrychange covers links, back/forward and the page's own pushState/replaceState; without the
  // Navigation API, back/forward and #hash changes fire popstate and hashchange, and the page's own
  // pushState/replaceState fire nothing, so those two are wrapped (#1227).
  if (navigation) navigation.addEventListener('currententrychange', update)
  else {
    for (const type of ['popstate', 'hashchange']) addEventListener(type, update)
    for (const method of ['pushState', 'replaceState'] as const) {
      const go = history[method]
      history[method] = (...args) => {
        go.apply(history, args)
        update()
      }
    }
  }
}

/**
 * The current page's query, as a store kept in step with `currentUrl`: `let query = shared(searchParams)`, then
 * `query?.get('q')`. `null` on the server, like `currentUrl`. Change it with `setSearch()`.
 * @example
 * ```tscl
 * <script>
 *   import { searchParams } from 'clarusjs/navigation'
 *   let query = shared(searchParams)
 * </script>
 * <p>Results for {{ query?.get('q') ?? 'everything' }}</p>
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/navigation#query-strings
 */
export const searchParams: Signal<URLSearchParams | null> = state(currentUrl.get() ? new URLSearchParams(currentUrl.get()!.search) : null)
effect(() => {
  const url = currentUrl.get()
  searchParams.set(url ? new URLSearchParams(url.search) : null)
})

/**
 * Change the current URL's query and go there: each key is set (a string or number), repeated (an array) or removed
 * (`null`); the path, hash and other params stay. Replaces the history entry by default, as a search box or filter
 * should (so Back leaves the page, not each keystroke); `{ replace: false }` adds one. Keeps the scroll position by
 * default (`{ scroll: true }` goes to the top, as a new page does), and with it focus: a search field keeps it while
 * the results change, and the page's title isn't announced again (`focus`, default `scroll`, says otherwise).
 * @example
 * ```ts
 * setSearch({ q: input.value, page: null }) // a new search starts at page 1
 * setSearch({ page: 3 }, { replace: false }) // pages are worth a Back step
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/navigation#query-strings
 */
export function setSearch(changes: Record<string, string | number | null | readonly (string | number)[]>, options: { replace?: boolean; state?: unknown; scroll?: boolean; focus?: boolean } = {}): Promise<void> {
  if (!browser) return Promise.resolve()
  const url = new URL(location.href)
  // The query's pairs as written (#1972): only the changed keys' are rewritten, so the others keep their encoding
  // (%20, a,b, an empty value) and order. A changed key takes the place of its first pair.
  let pairs = url.search.slice(1).split('&').filter(Boolean)
  const name = (pair: string) => { try { return decodeURIComponent(pair.split('=')[0]!.replace(/\+/g, ' ')) } catch { return pair } }
  for (const [key, value] of Object.entries(changes)) {
    const fresh = value === null ? [] : [value].flat().map((v) => new URLSearchParams([[key, String(v)]]).toString())
    const at = pairs.findIndex((p) => name(p) === key)
    pairs = pairs.filter((p) => name(p) !== key)
    pairs.splice(at < 0 ? pairs.length : at, 0, ...fresh)
  }
  url.search = pairs.join('&')
  return navigate(url, { replace: options.replace ?? true, state: options.state, scroll: options.scroll ?? false, focus: options.focus })
}

/**
 * Set the current URL's #hash (`'slider'` or `'#slider'`; `''` removes it), as a picker that keeps its selection in the
 * URL does: the history entry replaced and the scroll kept by default (`{ replace: false }` adds an entry, `{ scroll:
 * true }` goes to the element with that id). The path and query stay; `currentUrl` follows.
 * @example
 * ```ts
 * setHash('slider') // /components#slider: no scroll, no new Back step
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/navigation#the-hash
 */
export function setHash(value: string, options: { replace?: boolean; scroll?: boolean } = {}): Promise<void> {
  if (!browser) return Promise.resolve()
  const url = new URL(location.href)
  url.hash = value
  const replace = options.replace ?? true
  // No hash: not a fragment navigation, so a navigate() would load or swap the page. The entry is changed in place.
  if (!url.hash) return Promise.resolve(replace ? history.replaceState(history.state, '', url) : history.pushState(null, '', url))
  return navigate(url, { replace, scroll: options.scroll ?? false })
}

/**
 * What `navigate(url, { state })` stored with the current history entry (`undefined` if nothing, or on the server).
 * Kept by the browser for Back and Forward, not in the URL: for things like where the visitor came from.
 * @example
 * ```ts
 * await navigate('/results', { state: { from: 'search' } })
 * // later, on /results:
 * const from = (navigationState() as { from?: string } | undefined)?.from
 * ```
 * @stability stable
 * @see https://clarusjs.com/guide/navigation#history-state
 */
export function navigationState<T = unknown>(): T | undefined {
  if (!browser) return undefined
  const entry = navigation?.currentEntry
  return (entry ? entry.getState() : history.state) as T | undefined
}

let owner = 0 // the latest navigate(): it sets and clears the loader's focus flag

/**
 * Notes where focus is, for focus: false: returns a function that puts it back after the navigation. The browser resets
 * focus once it ends (its focusReset, 'after-transition'), and a swap may have replaced the element (a page re-rendered,
 * the field not data-cl-persist): then its counterpart in the new page, by id, else by tag and name, the same one of
 * those. The caret too, and without scrolling, as the position was kept. Nothing when focus moved on meanwhile.
 */
function refocus(): (() => void) | null {
  const el = document.activeElement as HTMLInputElement | null
  if (!el || el == document.body) return null
  const name = el.getAttribute('name')
  const key = el.id ? `#${CSS.escape(el.id)}` : name && `${el.localName}[name="${CSS.escape(name)}"]`
  const nth = key ? [...document.querySelectorAll(key)].indexOf(el) : -1
  const start = el.selectionStart
  const end = el.selectionEnd
  return () => {
    const now = document.activeElement
    if (now && now != document.body && now != el) return
    // The same field keeps its own caret (typed on meanwhile); a replacement gets the one noted.
    if (el.isConnected) return el.focus({ preventScroll: true })
    const next = key && document.querySelectorAll<HTMLInputElement>(key)[nth]
    if (!next) return
    next.focus({ preventScroll: true })
    try {
      if (start != null && end != null) next.setSelectionRange(start, end)
    } catch {} // a field without a caret (type=email, number)
  }
}

let stateWarned = false

/**
 * Go to `to`, as a link click would: the page's navigator swaps or renders it. Resolves once the new page is shown,
 * and also when the navigation is cancelled or a newer one replaces it (so check `currentUrl` when it matters);
 * rejects when it fails. After it, focus moves to the new page's heading and its title is announced, unless
 * `focus: false` (the default with `scroll: false`): then focus stays where it is (#802).
 * @example
 * ```ts
 * async function save() {
 *   await post(form)
 *   await navigate('/account', { replace: true })
 * }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#navigate
 * @see https://clarusjs.com/guide/fragment-navigation
 */
export async function navigate(to: string | URL, options: { replace?: boolean; state?: unknown; scroll?: boolean; focus?: boolean } = {}): Promise<void> {
  if (!browser) return
  if (typeof to === 'string') to = addBase(siteBase(), to) // a path without the site's base, as everywhere
  // #1887: an address from a query parameter or a guard never runs script or loads data in the page. The URL parser
  // drops the tabs, newlines and leading control characters a browser ignores in a scheme, so `java\tscript:` is caught.
  const { protocol } = new URL(String(to), location.href)
  if (protocol != 'http:' && protocol != 'https:') throw new TypeError(`navigate(): only http and https addresses, not ${protocol}`)
  const scroll = options.scroll ?? true
  // A #hash in this page scrolls to its target as the URL changes, and no navigator sees it (never a page load):
  // scroll: false makes that scroll a jump (a smooth one can't be cancelled) and puts the position back at once,
  // before a frame is drawn (#1228). ponytail: the page's scroll only; a #hash in a smooth scroll container moves it.
  const [x, y] = [scrollX, scrollY]
  const { style } = document.documentElement
  const smooth = style.scrollBehavior
  if (!scroll) style.scrollBehavior = 'auto'
  const stayPut = () => scroll || (scrollTo(x, y), (style.scrollBehavior = smooth))
  if (!navigation) {
    // A page load carries no history state (#904·9): said once, in development
    if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV && options.state !== undefined && !stateWarned) {
      stateWarned = true
      console.warn('[clarusjs] navigate(): no Navigation API here, so the page loads without its state; keep what it needs in the URL')
    }
    return void (options.replace ? location.replace(String(to)) : location.assign(String(to)), stayPut())
  }
  const keep = (options.focus ?? scroll) === false
  // focus: false (#802): the loader leaves focus where it is and announces nothing after this navigation's swap. Set
  // here, not in the navigator, whose script every page with fragments loads (its size budget): a link click never
  // sets it. The latest navigation owns it: one it replaced (typing on) doesn't clear it when it ends.
  const stay = globalThis as { __clStay?: boolean }
  const own = ++owner
  stay.__clStay = keep
  const back = keep ? refocus() : null
  try {
    // scroll: false reaches the navigator (navigate.ts) as info: it keeps the scroll position for this navigation.
    const { finished } = navigation.navigate(String(to), { history: options.replace ? 'replace' : 'auto', state: options.state, info: { scroll } })
    stayPut()
    await finished
    back?.()
  } catch (err) {
    if ((err as Error).name != 'AbortError') throw err
  } finally {
    if (owner == own) stay.__clStay = false
  }
}

/**
 * Stops the navigation in progress, like the browser's stop button: its requests are cancelled and, where the URL was
 * held while loading (push and replace in browsers with precommit handlers), page and URL stay as they were. Hooks
 * see it through `t.signal`. Like the stop button, it also stops the page's own loading (images still arriving).
 * @example
 * ```tscl
 * <button (click)="abort()">Stop loading</button>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#abort
 */
export function abort(): void {
  if (browser) stop()
}

/**
 * Back one entry, like the browser's back button.
 * @example
 * ```tscl
 * <button (click)="back()">Back</button>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#back
 */
export function back(): void {
  if (browser) history.back()
}

// A hook listens on the Navigation API for as long as the island that registered it (no-op without the API).
function hook(type: string, listener: (e: Event & { navigationType?: string; destination?: { url: string }; error?: unknown }) => void): void {
  if (!navigation) return
  navigation.addEventListener(type, listener)
  onDispose(() => navigation.removeEventListener(type, listener))
}

/**
 * Before any navigation (links, forms, back/forward, `navigate()`). Return `false` to cancel it, a URL (a path, as
 * `navigate()` takes it, or a `URL`) to go there instead, or nothing (or `true`) to go on; or a promise of one of these, which a
 * navigation clarusjs takes over (fragments, client routes) waits for before it fetches the page, in the `guarding`
 * phase. `nav.cancel()` cancels too, while the hook runs. A browser hook is for the visitor (unsaved work, a sign-in
 * prompt), never protection: the server's guard decides what a request gets. One that throws or rejects cancels the
 * navigation, and its error is reported. Back/forward can only be cancelled where
 * the browser allows it. Without the Navigation API, navigations are page loads and hooks don't run.
 * @example
 * ```ts
 * beforeNavigate(async (to) => {
 *   if (!signedIn()) return `/sign-in?next=${encodeURIComponent(to.pathname)}`
 *   if (dirty() && !(await confirmLeave())) return false
 * })
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#beforenavigate
 */
export function beforeNavigate(fn: (to: URL, nav: { type: string; cancel(): void }) => boolean | string | URL | void | Promise<boolean | string | URL | void>): void {
  hook('navigate', (e) => {
    // #1946: a hook that throws or rejects cancels (fails closed), its error reported: it never lets the page through
    const no = (x: unknown) => (reportError(x), false)
    let r: unknown
    try { r = fn(new URL(e.destination!.url), { type: e.navigationType!, cancel: () => e.preventDefault() }) } catch (x) { r = no(x) }
    // A promise: the navigator's guarding step waits for it. Otherwise it applies at once, to any navigation.
    r instanceof Promise ? guards.push(r.catch(no)) : answer(r, () => e.preventDefault(), e.navigationType == 'replace')
  })
}

// A hook's answer: false cancels; a URL cancels and goes there (pushed, unless this navigation replaces its entry or
// its URL is already in); anything else goes on.
function answer(r: unknown, cancel: () => void, replace: boolean): void {
  if (r === false || typeof r == 'string' || r instanceof URL) {
    cancel()
    if (r) navigate(r, { replace }).catch(() => {}) // a failure is reported as the new navigation's (onNavigateError)
  }
}

/**
 * After a navigation within the page finished: the new page is in and its islands attached.
 * @example
 * ```ts
 * afterNavigate((to) => analytics.page(to.pathname))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#afternavigate
 */
export function afterNavigate(fn: (to: URL) => void): void {
  hook('navigatesuccess', () => fn(new URL(location.href)))
}

/**
 * A navigation failed (a fragment or a client page could not be loaded). The page then loads normally.
 * @example
 * ```ts
 * onNavigateError((to, error) => report(error, { url: to.href }))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#onnavigateerror
 */
export function onNavigateError(fn: (to: URL, error: unknown) => void): void {
  // Where it was going: a navigation that failed before its URL changed (held while loading) never became current.
  let to = ''
  hook('navigate', (e) => { to = e.destination!.url })
  // A navigation cancelled (by a newer one, or stop()) is no failure (#1493)
  hook('navigateerror', (e) => (e.error as Error)?.name != 'AbortError' && fn(new URL(to || location.href), e.error))
}

/**
 * The navigation in progress, as a store (`let nav = shared(navigating)`): `null` when idle, else where it goes and
 * its phase, `'guarding'` (beforeNavigate hooks still deciding), `'loading'` (the next page is fetched) or
 * `'swapping'` (it replaces this one). For CSS alone, `<html data-cl-navigating>` carries the phase.
 * @example
 * ```tscl
 * <script>
 *   import { navigating } from 'clarusjs/navigation'
 *   let nav = shared(navigating)
 * </script>
 * @if (nav) { <div class="progress" role="status">Loading {{ nav.to.pathname }}…</div> }
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#navigating
 */
export const navigating: Signal<Transition | null> = state(null)
const before: ((t: Transition) => unknown)[] = []
const after: ((t: Transition) => unknown)[] = []
const pages: Signal<unknown>[] = [] // perPage() stores
// The current navigation's async beforeNavigate answers, awaited at its guarding step (#1544).
let guards: unknown[] = []
// The page's navigator (the router or fragments, a separate script) reports each step here and waits for it.
if (browser) {
  // The browser already animated this navigation (a swipe back on iOS or Android): no view transition on top of it.
  // A new navigation: its own hooks' answers (this listener comes before any hook's).
  navigation?.addEventListener('navigate', (e) => {
    const n = e as Event & { hasUAVisualTransition?: boolean; navigationType: string; destination: { index: number } }
    animated = n.hasUAVisualTransition
    // Its direction, for the transition's types (#903·7): Back goes to an earlier entry; anything else is forward
    backward = n.navigationType == 'traverse' && n.destination.index < (navigation as unknown as { currentEntry: { index: number } }).currentEntry.index
    guards = []
  })
  ;(globalThis as { __clNav?: unknown }).__clNav = async (step: string | undefined, t: Transition) => {
    navigating.set(step ? { ...t } : null)
    if (step != 'swapping') done?.() // the new page is in (or the navigation ended): the transition animates
    // false stops it (held URL: page and URL stay); a URL supersedes it, replacing its entry once its URL is in. Not
    // once a newer navigation (or the visitor's stop) took over meanwhile.
    if (step == 'guarding') for (const r of await Promise.all(guards)) t.signal.aborted || answer(r, stop, t.type == 'replace' || location.href != t.from.href)
    // perPage() stores start again once the old page is out, before the new one's islands attach: the navigator's
    // attach (navigated) comes right after the swap; another (a row's, a leaving island's) passes through.
    // ponytail: the client router renders the next page before this, from the stores' current values, so an island
    // there that attaches later (attach="interaction") shows the old value until it attaches. Rendering it from the
    // initial values needs the router to render with per-page values swapped in.
    const g = globalThis as { __clAttach?: (root: unknown, navigated?: unknown) => unknown }
    const attach = g.__clAttach
    if (step == 'swapping' && pages[0] && attach) g.__clAttach = (root, navigated) => {
      if (navigated) {
        g.__clAttach = attach
        attach(document.createDocumentFragment()) // the old page's islands stop first (the loader's sweep): none sees it
        // #1904: a keyed store the new page sends starts from its value (the page was rendered with it), else its initial
        const sent = (globalThis as { __clSent?: Record<string, unknown> }).__clSent, has = (k?: string) => k != null && !!sent && Object.hasOwn(sent, k)
        try { batch(() => { for (const s of pages as (Signal<unknown> & { k?: string })[]) s.set(has(s.k) ? sent![s.k!] : s.initial) }) } catch (x) { reportError(x) } // the page goes on
      }
      return attach(root, navigated)
    }
    const hooks = step == 'swapping' ? before : step == 'swapped' ? after : []
    // Each hook is awaited in turn; one whose island was released meanwhile (by an earlier hook) is skipped.
    for (const hook of [...hooks]) if (hooks.includes(hook)) await hook(t)
    // A view transition: the browser snapshots this page, then the swap (which waits for this) runs inside it.
    const start = (document as { startViewTransition?(update: unknown): { ready: Promise<void>; finished: Promise<void> } }).startViewTransition
    // Not under reduced motion unless the site asked (#903·7): the page then changes at once
    if (step == 'swapping' && transitions && start && !animated && (motion || !matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      // The update ends once the new page is in: the navigator's next __clAttach comes right after the swap. Not at
      // `swapped`, after the islands load: a slow chunk froze the old page and lost clicks (#903).
      const g = globalThis as { __clAttach?: (...a: unknown[]) => unknown }
      const attach = g.__clAttach
      // Only the navigator's attach (navigated: 1, or the fragments' kept Map): a list row's or a leaving island's, before the swap, passes through.
      if (attach) g.__clAttach = (root, navigated) => { if (navigated) { g.__clAttach = attach; done?.() } return attach(root, navigated) }
      // Kept elements animate as themselves (#903·8): named match-element for the transition (Chromium 137+), unless
      // they have a name of their own, inline or from a stylesheet (#1872 review); the name goes once it's over.
      const kept = [...document.querySelectorAll<HTMLElement>('[data-cl-persist]')].filter((e) => /^(none)?$/.test(getComputedStyle(e).viewTransitionName))
      for (const e of kept) e.style.viewTransitionName = 'match-element'
      // A newer page change (Back before this one swapped) skips this transition: its ready rejects, as expected.
      await new Promise<void>((snapshot) => {
        const update = () => { snapshot(); return new Promise<void>((r) => (done = r)) }
        let v
        // Its types (#903·7), for :active-view-transition-type(): Chromium 111 to 124 take only the function
        try { v = start.call(document, { update, types: [t.type, backward ? 'back' : 'forward'] }) } catch { v = start.call(document, update) }
        v.ready.catch(() => {})
        v.finished.finally(() => { for (const e of kept) e.style.viewTransitionName = '' }).catch(() => {})
      })
    }
  }
}
let transitions = false
let motion: boolean | undefined
let backward = false
let animated: boolean | undefined
let done: (() => void) | undefined

/**
 * Page changes run as view transitions where the browser has them (`document.startViewTransition`), so CSS
 * `::view-transition-*` rules animate them; elsewhere they stay instant. Call it once, from any island's script.
 * `beforeSwap` hooks run before the browser's snapshot, `afterSwap` hooks once the new page is in. Each transition's
 * types are the navigation's type and its direction (`back` or `forward`), for `:active-view-transition-type()`; kept
 * elements (`data-cl-persist`) are named `match-element` while it runs. Under reduced motion pages change at once,
 * unless `reducedMotion: true`.
 * @param options.reducedMotion Keep the transition when the visitor asks for less motion.
 * @example
 * ```ts
 * // in the layout's island script
 * viewTransitions()
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#viewtransitions
 */
export function viewTransitions(options?: { reducedMotion?: boolean }): void {
  transitions = true
  motion = options?.reducedMotion
}

function inBetween(hooks: ((t: Transition) => unknown)[], fn: (t: Transition) => unknown): void {
  if (!browser) return
  hooks.push(fn)
  onDispose(() => hooks.splice(hooks.indexOf(fn), 1))
}

/**
 * Runs once the next page is loaded, before it replaces this one (animate out, save state). Return a promise to
 * make the navigation wait; `t.signal` aborts when a newer navigation takes over. A hook that throws makes the page
 * load normally.
 * @example
 * ```ts
 * beforeSwap(() => document.querySelector('main')?.animate({ opacity: [1, 0] }, 150).finished)
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#beforeswap
 */
export function beforeSwap(fn: (t: Transition) => unknown): void {
  inBetween(before, fn)
}

/**
 * Runs once the new page is in and its islands attached (animate in, move focus). Return a promise to make the
 * navigation wait for it.
 * @example
 * ```ts
 * afterSwap(() => document.querySelector('h1')?.focus())
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#afterswap
 */
export function afterSwap(fn: (t: Transition) => unknown): void {
  inBetween(after, fn)
}

/**
 * A store that starts again on each page: back to its initial value when the client router or fragment navigation
 * shows another page (a filter, a selection, a wizard's step), as a full page load would. It resets after the old
 * page goes and before the new page's islands attach, so neither shows the other's value. A keyed store the next page
 * sends (`state(x, { key })`) starts from that page's value instead. Returns the store.
 * @example
 * ```ts
 * // stores/filter.ts
 * import { perPage } from 'clarusjs/navigation'
 * export const filter = perPage(state<'all' | 'open' | 'done'>('all'))
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#perpage
 */
export function perPage<T>(store: Signal<T>): Signal<T> {
  pages.push(store as Signal<unknown>)
  return store
}

/**
 * Route → params. Filled in by the generated .clarusjs/routes.d.ts (declaration merging; see `clarusjs check`).
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#href
 */
export interface Routes {}
/**
 * Without the generated routes any path is accepted; with them, only real routes.
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#href
 */
export type RouteName = [keyof Routes] extends [never] ? string : Extract<keyof Routes, string>
type ParamsOf<R> = R extends keyof Routes ? Routes[R] : Record<string, string>

/**
 * A page's URL from its route, as its file names it, with the site's base: `href('/releases/[version]',
 * { version: '0.8.0' })` is `'/releases/0.8.0'`. With .clarusjs/routes.d.ts (written by `clarusjs check`), a route
 * that doesn't exist or a missing param is a type error. Params are encoded.
 * @example
 * ```tscl
 * <a [href]="href('/releases/[version]', { version: '0.8.0' })">0.8.0</a>
 * ```
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#href
 */
export function href<R extends RouteName>(
  route: R,
  // Without the generated routes, params are optional; with them, required exactly when the route has required ones.
  ...params: [keyof Routes] extends [never] ? [Record<string, string>?] : keyof ParamsOf<R> extends never ? [] : {} extends ParamsOf<R> ? [ParamsOf<R>?] : [ParamsOf<R>]
): string {
  const base = sitePrefix((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/')
  return base + fillRoute(route, params[0] ?? {})
}

const siteBase = () => sitePrefix((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + '/'

/** `path` with `base` in front, when it's root-relative (one `/`). @internal withBase() and navigate() call this. */
export function addBase(base: string, path: string): string {
  const b = base.replace(/\/$/, '')
  // already under it (href() gives such paths): as it is, so the base never doubles
  return path.startsWith('/') && !path.startsWith('//') && !underBase(b, path) ? b + path : path
}

/** `url` without a leading `base`: the reverse of addBase(). @internal withoutBase() calls this. */
export function removeBase(base: string, url: string): string {
  const b = base.replace(/\/$/, '')
  if (!b) return url
  if (!underBase(b, url)) return url
  const rest = url.slice(b.length)
  return rest.startsWith('/') ? rest : '/' + rest // '/docs?q=1' → '/?q=1'
}

/**
 * A root-relative path with the site's base (Vite's `base`): `withBase('/guide')` is `/docs/guide` at a site under
 * `/docs/`; a path already under it is returned as it is. For URLs built in code (`fetch()`, a link from data); templates' URL attributes get the base by themselves.
 * Full URLs, `//host`, `#…`, `?…` and relative paths are returned as they are.
 * @example
 * fetch(withBase('/api/items'))
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#withbase
 */
export function withBase(path: string): string {
  return addBase(siteBase(), path)
}

/**
 * A URL's path without the site's base, the reverse of `withBase()`: `/docs/guide` is `/guide` at a site under
 * `/docs/`, to compare a link (which has the base) with a route (which doesn't). Others are returned as they are.
 * @example
 * withoutBase(link.getAttribute('href')) === '/guide'
 * @stability stable
 * @see https://clarusjs.com/reference/navigation#withoutbase
 */
export function withoutBase(url: string): string {
  return removeBase(siteBase(), url)
}
