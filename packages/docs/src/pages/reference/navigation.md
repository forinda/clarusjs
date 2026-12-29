---
title: "clarusjs/navigation"
group: "APIs"
order: 5
description: "currentUrl, searchParams, navigate, setSearch, navigationState, the navigation hooks, navigating, view transitions and href: the exact contract of each."
---

# clarusjs/navigation

<p class="td-lead">Moving between pages from code, and hooking into it. For the how-to, see <a href="/guide/navigation">Navigation</a>, <a href="/guide/fragment-navigation">Fragment navigation</a> and <a href="/guide/client-routes">Client routes</a>.</p>

```ts
import { currentUrl, searchParams, navigate, setSearch, beforeNavigate, navigating, href } from 'clarusjs/navigation'
```

The hooks (`beforeNavigate`, `afterNavigate`, `onNavigateError`, `beforeSwap`, `afterSwap`) belong to the island that registers them: they stop when it leaves the page.

## currentUrl

```ts
const currentUrl: Signal<URL | null>
```

The current page's URL, as a store. It follows links, back and forward, and the page's own `pushState`/`replaceState`.

### Caveats

- **It's `null` on the server.** Pass the page's path as a prop when the server HTML needs it.

### Usage

```tscl
<script>
  import { currentUrl } from 'clarusjs/navigation'
  let here = shared(currentUrl)
</script>
<a href="/guide" [class]="here?.pathname === '/guide' ? 'active' : ''">Guide</a>
```

## navigate()

```ts
navigate(to: string | URL, options?: { replace?: boolean; state?: unknown; scroll?: boolean }): Promise<void>
```

Goes to `to`, as a link click would: the page's navigator swaps or renders the new page.

### Parameters

- **`to`**: the address. A root-relative path (`/account`) gets the site's [base](/guide/deploy#a-site-under-a-path), unless it's already under it (as `href()`'s are). It must be an `http:` or `https:` address, or one relative to the page {since=0.43.1}: any other scheme (`javascript:`, `data:`) is refused, so an address taken from a query parameter, such as `?next=`, can't run script in the page.
- **`options.replace`**: replace the current history entry instead of adding one.
- **`options.state`**: history state for the new entry, read back with `navigationState()`. It needs the Navigation API: where a browser has none, `navigate()` is a plain page load, which carries no state (development warns once), so keep what the next page must have in the URL.
- **`options.scroll`**: `false` keeps the scroll position; by default the new page starts at the top (or at its `#hash`), and Back and Forward restore where the visitor was.

### Returns

A promise that resolves once the new page is shown. It also resolves when the navigation is cancelled, or a newer one replaces it: check `currentUrl` when that matters. It rejects when the navigation fails. It rejects with a `TypeError`, going nowhere, when `to` has another scheme.

### Caveats

- **Without the browser's Navigation API** it loads the page normally (`location.assign`, or `replace`).

### Usage

```ts
async function save() {
  await post(form)
  await navigate('/account', { replace: true })
}
```

## searchParams {since=0.17.0}

```ts
const searchParams: Signal<URLSearchParams | null>
```

The current page's query, as a store kept in step with `currentUrl`.

### Caveats

- **It's `null` on the server**, like `currentUrl`.
- **Read it, don't write it.** Change the query with `setSearch()`: writing the store doesn't move the page.

### Usage

```tscl
<script>
  import { searchParams } from 'clarusjs/navigation'
  let query = shared(searchParams)
</script>
<p>Results for {{ query?.get('q') ?? 'everything' }}</p>
```

## setSearch() {since=0.17.0}

```ts
setSearch(changes: Record<string, string | number | null | readonly (string | number)[]>, options?: { replace?: boolean; state?: unknown; scroll?: boolean }): Promise<void>
```

Changes the current URL's query and goes there, as `navigate()` does. The path, the hash and other params stay.

### Parameters

- **`changes`**: per key, a value sets it (in place, if it was there), an array repeats it (`?tag=a&tag=b`), `null` removes it.
- **`options.replace`**: `true` by default, so a search box or filter doesn't fill Back with every change; `false` adds an entry (pagination).
- **`options.state`**: history state for the entry.
- **`options.scroll`**: `false` by default (the visitor stays where they are); `true` goes to the top.

### Returns

The same promise as `navigate()`. On the server it resolves at once and does nothing.

## setHash() {since=0.32.0}

```ts
setHash(value: string, options?: { replace?: boolean; scroll?: boolean }): Promise<void>
```

Sets the current URL's `#hash` and goes there, as `navigate()` does; the path and query stay, and `currentUrl` follows.

### Parameters

- **`value`**: the hash, with or without its `#`; `''` removes it.
- **`options.replace`**: `true` by default, so a picker doesn't fill Back with every click; `false` adds an entry.
- **`options.scroll`**: `false` by default (the visitor stays where they are); `true` scrolls to the element with that id, as a link does.

### Returns

The same promise as `navigate()`. On the server it resolves at once and does nothing.

### Usage

```ts
setSearch({ q: input.value, page: null }) // a new search starts at page 1
setSearch({ page: 3 }, { replace: false }) // worth a Back step
```

## navigationState() {since=0.17.0}

```ts
navigationState<T = unknown>(): T | undefined
```

What `navigate(url, { state })` (or `setSearch(…, { state })`) stored with the current history entry. The browser keeps it for Back and Forward; it isn't in the URL, so a shared link doesn't carry it.

### Caveats

- **`undefined` on the server**, and when the entry has none.
- **Keep it small and serializable**: the browser stores it with the history entry.

### Usage

```ts
await navigate('/results', { state: { from: 'search' } })
// on /results
const from = navigationState<{ from?: string }>()?.from
```

## abort()

```ts
abort(): void
```

Stops the navigation in progress, like the browser's stop button. Its requests are cancelled. Where the URL was held while loading, the page and the URL stay as they were. Hooks see it through `t.signal`.

### Caveats

- **Like the stop button,** it also stops the page's own loading, such as images still arriving.

## back()

```ts
back(): void
```

Back one entry, like the browser's back button.

```tscl
<button (click)="back()">Back</button>
```

## beforeNavigate()

```ts
beforeNavigate(fn: (to: URL, nav: { type: string; cancel(): void }) => boolean | string | URL | void | Promise<boolean | string | URL | void>): void
```

Runs before any navigation: links, forms, back and forward, and `navigate()`. What it returns decides:

- **`false`** cancels the navigation (as `nav.cancel()` does).
- **A URL** (a path, which gets the site's base as in `navigate()`, or a `URL`) goes there instead: a new navigation that replaces this one, and the hooks run for it too (so let the URL a hook redirects to go on). It adds a history entry, unless this one was a replace or its URL is already in the address bar (Back and Forward), then it replaces that entry.
- **Nothing** (or `true`) lets it go on.
- **A throw or a rejected promise** cancels it {since=0.44.0} (the hook fails closed), and the error is reported (`reportError`, the console).
- **A promise** of one of these is awaited. A navigation clarusjs takes over (fragment navigation, client routes) waits for it before it fetches the next page: meanwhile its phase is `guarding` ([`navigating`](#navigating), `<html data-cl-navigating="guarding">`).

```ts
beforeNavigate(async (to) => {
  if (!signedIn()) return `/sign-in?next=${encodeURIComponent(to.pathname)}`
  if (dirty() && !(await confirmLeave())) return false
})
```

Try it on [Ask before leaving](/demos/before-navigate): its links wait for your answer.

### Caveats

- **A hook is for the visitor, never protection.** It runs in the browser, where anyone can skip it. The server decides what a request gets: protect pages and endpoints with a [guard](/guide/auth#guarding-a-folder).
- **Only a value returned as it is applies to every navigation.** A promise holds only navigations clarusjs takes over: a full page load (a link to a page without a fragment, another site) can't wait, so it goes on. Answer at once when it must stop those too.
- **Back and forward** can only be cancelled where the browser allows it, and only by an answer returned as it is: an async `false` on them stops the page loading, but the address already shows the entry they went to.
- **`nav.cancel()`** works only while the hook runs: after an `await`, return `false` instead.
- **Without the Navigation API**, navigations are normal page loads and hooks don't run: the server's guards still apply.
- **A hook that throws, or whose promise rejects,** cancels the navigation {since=0.44.0} and its error is reported: a broken hook keeps the visitor on the page, never lets them through. (Before 0.44, a rejection loaded the destination in full.)

## afterNavigate()

```ts
afterNavigate(fn: (to: URL) => void): void
```

Runs after a navigation within the page has finished: the new page is in, and its islands are attached. It runs for a `#hash` link on the same page too (the URL changed, the page didn't): compare `to.pathname` with the last one to count page views only.

```ts
afterNavigate((to) => analytics.page(to.pathname))
```

## perPage() {since=0.42.0}

```ts
perPage<T>(store: Signal<T>): Signal<T>
```

Makes a store start again on each page: when the client router or fragment navigation shows another page, the store goes back to its initial value, as it would on a full page load. It resets once the old page is out and before the new page's islands attach, so neither page shows the other's value. Returns the store. A keyed store (`state(x, { key })`) that the next page sends starts from that page's value instead {since=0.44.0}: the server rendered the page with it, so the page doesn't flip when its islands attach. A `#hash` link on the same page and `setHash()` don't reset it: the page stays. `setSearch()` does: it navigates to the page with its new query, which swaps the page in again. With the client router, the next page is rendered before the reset: an island on it that attaches later (`attach="interaction"`, `"visible"`, `"idle"`) shows the store's previous value until it attaches.

```ts
// stores/filter.ts
import { state } from 'clarusjs/runtime'
import { perPage } from 'clarusjs/navigation'

export const filter = perPage(state<'all' | 'open' | 'done'>('all'))
```

Without it, a store lives as long as the document: across every page the navigator shows, until a full load. See [Shared stores](/guide/stores#one-page-at-a-time).

## onNavigateError()

```ts
onNavigateError(fn: (to: URL, error: unknown) => void): void
```

Runs when a navigation fails: a fragment or a client page couldn't be loaded. The page then loads normally, except offline: the visitor stays on the page, and the link works again once they are back online. A link from a fragment page to a page with no fragment to swap in (a file, a missing page, a client route, a redirect, a page from a newer deploy) isn't a failure: that page loads normally, and this doesn't run. Nor is a client route whose data the server answers with a missing page (a 404): it loads normally too. A page whose render throws on the server (its fragment or data answered with a 5xx) is reported, with the status as `error` (`500`), then loads normally. A navigation that is cancelled (a newer one replaces it, or `stop()`) isn't reported either.

```ts
onNavigateError((to, error) => report(error, { url: to.href }))
```

## navigating

```ts
const navigating: Signal<Transition | null>
```

The navigation in progress, as a store. It's `null` when idle. Otherwise it's a `Transition`:

- **`from`** and **`to`**: where it comes from and where it goes;
- **`type`**: `push`, `replace`, `reload` or `traverse`;
- **`phase`**: `'guarding'` while [`beforeNavigate`](#beforenavigate) hooks are still deciding, `'loading'` while the next page is fetched, `'swapping'` while it replaces this one;
- **`signal`**: aborts when a newer navigation takes over.

For CSS alone, `<html data-cl-navigating>` carries the phase.

```tscl
<script>
  import { navigating } from 'clarusjs/navigation'
  let nav = shared(navigating)
</script>
@if (nav) { <div class="progress" role="status">Loading {{ nav.to.pathname }}…</div> }
```

## viewTransitions()

```ts
viewTransitions(options?: { reducedMotion?: boolean }): void
```

Page changes run as view transitions where the browser has them (`document.startViewTransition`), so CSS `::view-transition-*` rules animate them. Elsewhere they stay instant, and so does a page change the browser already animated (`NavigateEvent.hasUAVisualTransition`, a swipe back on iOS or Android). Call it once, from any island's script. For an element inside a page (an `@if` branch entering and leaving), see [`@transition`](/guide/animations#transition) instead.

Each transition carries two types {since=0.43.0}: the navigation's (`push`, `replace`, `reload` or `traverse`) and its direction (`back` for Back to an earlier entry, `forward` otherwise), so CSS can pick an animation:

```css
:active-view-transition-type(back)::view-transition-old(root) { animation-name: slide-out-right; }
:active-view-transition-type(back)::view-transition-new(root) { animation-name: slide-in-left; }
```

Elements kept across pages (`data-cl-persist`) are named `match-element` while the transition runs, so each animates as itself rather than fading with the page. One with a `view-transition-name` of its own keeps it.

### Caveats

- **Reduced motion:** when the visitor asks for less motion (`prefers-reduced-motion: reduce`), pages change at once. Pass `{ reducedMotion: true }` to keep the transition for them, for a crossfade gentle enough to keep.
- **Types and names need a recent Chromium:** types since 125 (older versions run the transition without them) and `match-element` since 137.
- **`beforeSwap` hooks run before the browser's snapshot,** and `afterSwap` hooks once the new page is in.

## beforeSwap()

```ts
beforeSwap(fn: (t: Transition) => unknown): void
```

Runs once the next page is loaded, before it replaces this one: to animate out, or save state. Return a promise to make the navigation wait. `t.signal` aborts when a newer navigation takes over. If the hook throws, the page loads normally.

```ts
beforeSwap(() => document.querySelector('main')?.animate({ opacity: [1, 0] }, 150).finished)
```

## afterSwap()

```ts
afterSwap(fn: (t: Transition) => unknown): void
```

Runs once the new page is in and its islands are attached: to animate in, or move focus. Return a promise to make the navigation wait.

```ts
afterSwap(() => document.querySelector('h1')?.focus())
```

## href()

```ts
href(route: RouteName, params?: Record<string, string>): string
```

A page's URL from its route, as its file names it, with the site's base: `href('/releases/[version]', { version: '0.8.0' })` is `'/releases/0.8.0'`. Params are encoded.

### Caveats

- **A param is one segment:** an empty value, `.` or `..` throws (an optional catch-all's empty value is its folder). A catch-all's value is a path; each of its segments follows the same rule.
- **Typed once `clarusjs check` has run:** it writes `.clarusjs/routes.d.ts`. After that, a route that doesn't exist or a missing param is a type error (`Routes`, `RouteName`).

### Usage

```tscl
<a [href]="href('/releases/[version]', { version: '0.8.0' })">0.8.0</a>
```

## withBase() {since=0.18.0}

```ts
withBase(path: string): string
```

A root-relative path with the site's base (Vite's `base`): `withBase('/api/items')` is `/docs/api/items` at a site under `/docs/`. For URLs built in code, such as `fetch()` or a link a script makes. A template's URL attributes (`href`, `src`…) get the base by themselves. A path already under the base, a full URL, `//host`, `#…`, `?…` and a relative path are returned as they are.

```ts
const items = await (await fetch(withBase('/api/items'))).json()
```

## withoutBase() {since=0.18.0}

```ts
withoutBase(url: string): string
```

The reverse: `/docs/guide` is `/guide` at a site under `/docs/`. Use it to compare a link (which has the base) with a route (which doesn't): `withoutBase(link.getAttribute('href')) === '/guide'`.
