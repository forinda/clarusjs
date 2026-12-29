---
title: "Navigation"
group: "Interactivity"
order: 8
description: "From islands: read where you are (path, query, params), move, keep a search or filter in the URL, pass history state, cancel, and show loading states."
---

# Navigation

<p class="td-lead">Islands move between pages with <code>clarusjs/navigation</code>. Navigations go through the page's navigator, <a href="/guide/fragment-navigation">fragments</a> or the <a href="/guide/client-routes">client router</a>, exactly like a link click.</p>

## Where am I

Three things describe the current page, and each has a store an island reads with `shared()`:

```tscl
<script>
  import { currentUrl, searchParams } from 'clarusjs/navigation'
  let here = shared(currentUrl)      // URL: here?.pathname, here?.hash
  let query = shared(searchParams)   // URLSearchParams: query?.get('q'), query?.getAll('tag')
</script>
<a href="/guide" [aria-current]="here?.pathname === '/guide' ? 'page' : null">Guide</a>
<p>Results for {{ query?.get('q') ?? 'everything' }}</p>
```

- **Both follow every move**: links, Back and Forward, `navigate()`, `setSearch()`, and the page's own `history.pushState()` and `history.replaceState()`, in browsers with or without the Navigation API. Back and Forward between entries the page made itself (an island's `pushState('?tab=2')`) stay on the page {since=0.44.0}: the router and fragment navigation leave them to it, so its islands keep their state and read the URL from these stores.
- **Both are `null` on the server**, which renders the page before any visitor's URL exists for a prerendered page. Write templates so `null` renders a sensible default (as above), or pass what the server knows as a prop.
- **The hash never reaches the server.** A tab picked from `here?.hash` renders the default on the server; when the island attaches, its text, `@if` branches and child components show the hash's tab, children's attributes included (`aria-selected`, `class`). Two limits: `tabindex` and `open` stay as the server wrote them, since a behaviour may have set them first, and an attribute the browser's render leaves out is kept, not removed. So give a child's attribute a value in every case (`aria-current="false"`, not `null`) when the hash can change it.
- **Route params** (`/blog/[slug]`) belong to the page: its `load()` gets `params` and returns them as inputs (see [Routing](/guide/routing#loading-data)). Pass the ones an island needs as props: `<like-button [slug]="slug" />`.

## Moving

```ts
import { navigate, back } from 'clarusjs/navigation'

await navigate('/guide/lists')                    // like clicking a link
await navigate('/search?q=x', { replace: true })  // replaces the current entry
back()                                             // like the back button
```

`navigate()` resolves once the new page is shown, and also when the navigation is cancelled (a `beforeNavigate` hook, `abort()`) or replaced by a newer one: resolving doesn't prove the page is shown, so check `currentUrl` when that matters. It rejects when the page fails to load. Without the Navigation API it is a normal page load. Island scripts also run on the server, where navigating does nothing.

### Typed routes

`href()` builds a page's URL from its route, as its file names it, with the site's base:

```ts
import { href } from 'clarusjs/navigation'

href('/guide/holes')                              // '/guide/holes'
href('/releases/[version]', { version: '0.8.0' }) // '/releases/0.8.0' (params are encoded)
navigate(href('/tour/[step]', { step: '2' }))
```

`clarusjs check` writes `.clarusjs/routes.d.ts`, every page's route and its params. With it, a route that doesn't exist or a missing param is a type error, at `file.tscl:line:col` in templates too. Add the file to your `tsconfig.json`'s `include` for the same errors in your editor. The client tour on this site builds its links this way. Plain `<a href="/typo">` links are checked by the build's link check instead.

## Query strings {since=0.17.0}

Keep a search, a filter or a page number in the URL, so a reload or a shared link shows the same thing. Read it with `searchParams`; change it with `setSearch()`:

```ts
import { setSearch } from 'clarusjs/navigation'

setSearch({ q: 'forms' })                  // ?q=forms, the rest of the query kept
setSearch({ q: 'forms', page: null })      // a new search starts at page 1: null removes a key
setSearch({ tag: ['a', 'b'] })             // ?tag=a&tag=b
setSearch({ page: 3 }, { replace: false }) // a page is worth a Back step
```

- **It replaces the history entry by default**, so Back leaves the page instead of undoing each search. Pass `{ replace: false }` for steps a visitor would want to go back through.
- **A key keeps its place** when you change its value; the path and the `#hash` stay.
- **The scroll position stays** too (see [Scroll](#scroll)).
- **It moves the page like a link**: with [fragments](/guide/fragment-navigation) the page is fetched again, so run it on submit or change, not on every keystroke.
- **Without the [client router](/guide/client-routes) or `fragments: true`, it loads a new document**, as `navigate()` does: nothing in the page survives, including a keyed [`resource()` cache](/guide/fetching#caching). Turn on fragments to keep the page.

Try it: search, filter, then reload or copy the address.

<query-demo />

## The hash {since=0.32.0}

A picker that keeps its selection in the URL (`/components#slider`) writes the `#hash` with `setHash()`: it replaces the history entry and keeps the scroll, so a click neither adds a Back step nor jumps to the element with that id. Read it back from `currentUrl`.

```ts
import { currentUrl, setHash } from 'clarusjs/navigation'

setHash('slider')                                // /components#slider, where the visitor is
setHash('')                                      // no hash
setHash('table', { replace: false, scroll: true }) // a Back step, and to #table
const picked = currentUrl.get()?.hash.slice(1)   // 'slider'
```

## Scroll {since=0.17.0}

The browser handles scrolling for every page change, as it does for full page loads:

- **Back and Forward** put the visitor where they were on that page.
- **A new page** (a link, `navigate()`) starts at the top; a link with a `#hash` scrolls to its target.
- **`setSearch()` stays where the visitor is**: a filter or a search shouldn't jump to the top. `{ scroll: true }` goes to the top instead.

These are jumps, as on a full page load, even when the site sets `scroll-behavior: smooth` (Tailwind's `scroll-smooth`): the page change doesn't animate a scroll across the new page. Links within the page (`#section`) keep the smooth scroll. The jump happens as the new page goes in, without waiting for its islands to load, so the new page is in place from its first frame (with [view transitions](/guide/navigation#view-transitions), as it fades in).

To stay put on any other change, pass `scroll: false`:

```ts
navigate('/inbox?selected=42', { scroll: false })  // the list stays where it was
navigate('#comments', { scroll: false })            // the #hash changes, the page doesn't move
```

## Focus {since=0.25.0}

After a page change, focus moves to the new page's heading (`main h1`; the `#hash` target, or an `autofocus` field in the new content, comes first) and its title is announced, so keyboard and screen reader users know where they are. A navigation that keeps the scroll position keeps focus too: `setSearch()` from a search field leaves the field focused while the results change, and the title isn't announced on each keystroke. `focus` says otherwise, either way:

```ts
setSearch({ q }, { focus: true })              // a search page that does want to move to its heading
navigate('/inbox?selected=42', { focus: false }) // stays on the list item, though the page scrolls to the top
```

When the swap replaced the focused field (the page re-rendered it), its counterpart in the new page gets focus, with the caret where it was: the same `id`, or else the same tag and `name`.

Without the Navigation API, page loads are the browser's own, and it does the same.

## History state {since=0.17.0}

Something to keep with a history entry, but not in the URL (where it came from, a scroll position): pass `state`, and read it back with `navigationState()`. The browser keeps it for Back and Forward; a shared link doesn't carry it.

```ts
import { navigate, navigationState } from 'clarusjs/navigation'

await navigate('/results', { state: { from: 'search' } })
// on /results, now or after Back and Forward:
const from = navigationState<{ from?: string }>()?.from
```

Keep it small and serializable. Without the Navigation API it is `history.state`.

## Cancelling

Three ways a navigation stops, each for a different job:

- **Before it starts**: `beforeNavigate` sees every navigation (a link, `navigate()`, Back) and may `cancel()` it, to keep unsaved work. Try the note below, then click a link in the sidebar.

```ts
import { beforeNavigate } from 'clarusjs/navigation'
beforeNavigate((to, nav) => { if (unsaved) nav.cancel() })
```

<leave-guard />

- **While it loads**: `abort()` stops the navigation in progress, like the browser's stop button. Its requests are cancelled, and page and URL stay as they were.
- **Your own work, when the page moves on**: each transition carries `signal`, which aborts when a newer navigation takes over. Hand it to anything you start for it, so stale work stops:

```ts
import { beforeSwap } from 'clarusjs/navigation'
beforeSwap(async (t) => {
  const res = await fetch(`/api/preview?path=${t.to.pathname}`, { signal: t.signal }) // dropped if the visitor clicks again
  cache.set(t.to.pathname, await res.json())
})
```

For an island's own requests while it stays on the page, see [Fetching](/guide/fetching): `resource()` cancels the previous request on its own.

## Loading states

Every page change goes through `guarding` (`beforeNavigate` hooks still deciding, usually a moment), `loading` (the next page is fetched), then `swapping` (it replaces this one). Show it two ways:

- **In CSS alone**: while one runs, `<html>` carries `data-cl-navigating="guarding"`, `"loading"` or `"swapping"`. This site's thin bar at the top is only that:

```css
html[data-cl-navigating] .progress { opacity: 1 }
```

  Most page changes take a few milliseconds: show the indicator only once one has taken longer, so a fast one never flashes it. An animation delay does it, with no script:

```css
.progress { opacity: 0 }
html[data-cl-navigating] .progress { animation: show 0s 200ms both } /* hidden for the first 200 ms */
@keyframes show { from { opacity: 0 } to { opacity: 1 } }
```

- **In an island**: `navigating` is the transition in progress, or `null`. It knows where it's going, so a link can show its own spinner:

```tscl
<script>
  import { navigating } from 'clarusjs/navigation'
  let nav = shared(navigating)   // null, or { from, to, type, phase, signal }
</script>
<a href="/reports" [aria-busy]="nav?.to.pathname === '/reports' ? 'true' : null">Reports</a>
```

## Hooks

Hooks registered in an island's script are released with the island.

```ts
import { beforeNavigate, afterNavigate, onNavigateError } from 'clarusjs/navigation'

beforeNavigate((to, nav) => { if (unsaved) nav.cancel() })
afterNavigate((to) => track(to.pathname))
onNavigateError((to, error) => report(error)) // the page then loads normally
```

## Transitions

Between `loading` and `swapping`, hooks can run code around the swap: animate out, then focus something on the new page.

```ts
import { beforeSwap, afterSwap } from 'clarusjs/navigation'

beforeSwap((t) => fadeOut(t.signal))                    // the next page is loaded; this one is still shown
afterSwap(() => document.querySelector('h1')?.focus())  // the new page is in, its islands attached
```

They run in order and may return a promise: the page change waits for it. `t.signal` aborts when a newer navigation takes over. A hook that throws makes the page load normally. While a link or `navigate()` loads, the address bar keeps the current URL (in browsers that support it; elsewhere it changes at once).

<swap-demo />

### View transitions

```ts
import { viewTransitions } from 'clarusjs/navigation'
viewTransitions() // once, from any island
```

Page changes then run as [view transitions](https://developer.mozilla.org/docs/Web/API/View_Transition_API) where the browser has them (the whole page, old to new: not [`@transition`](/guide/animations#transition), which animates an `@if` inside an island): a cross-fade by default, changed with `::view-transition-*` rules in your CSS. Elsewhere they stay instant. `beforeSwap` hooks run before the browser's snapshot of the old page, `afterSwap` hooks once the new one is in. The docs theme turns it on with `viewTransitions: true` in its config, as this site does. A page change the browser already animated, such as a swipe back on iOS or Android, runs without one, so it doesn't play twice.
