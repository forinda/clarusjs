---
title: "Shared stores"
group: "Interactivity"
order: 3
description: "Share state between islands with stores and shared()."
---

# Shared stores

<p class="td-lead">Put state that several islands use in a store: a module that exports <code>state()</code> values. Each island takes a local name for it with <code>shared()</code> and reads and writes it like its own state.</p>

```tscl
// stores/cart.ts
import { state } from 'clarusjs/runtime'
export const cart = state([])

// components/cart-count.tscl
<script>
  import { cart } from '../stores/cart.ts'
  let items = shared(cart)
</script>
<span>{{ items.length }} in cart</span>
```

In TypeScript, give the store's type to `state()`. Without it, `state([])` is a `Signal<never[]>` and nothing can be added to it:

```tscl
// stores/cart.ts
import { state } from 'clarusjs/runtime'

export type Item = { id: string; name: string }
export const cart = state<Item[]>([])

// components/cart-count.tscl
<script lang="ts">
  import { cart } from '../stores/cart.ts'
  let items = shared(cart)
</script>
<span>{{ items.length }} in cart</span>
```

On the server, a shared value is rendered from the store's initial value, never its current one, and each render gets its own copy: a server keeps modules alive across requests, so anything else could show one visitor's data to another. Store values must therefore be plain data that can be copied. A component rendered in the browser (a client route's page or layout, a child an island re-renders) renders the store's current value, uncopied: `shared(currentUrl)` works there too.

Server code that reads or writes a store directly (`get()` and `set()` in a `<script server>`, a `load()` or an endpoint) works on that request's own value: what one request sets, another never reads, even while both are rendering. A store set while its module loads, or outside any request (a timer refreshing a cache), sets the value every request starts from. Each request reads its own copy of that starting value, so changing it in place (`items.get().push(x)`) changes only that request's. Keep store values plain data (objects, arrays, `Map`, `Set`, `Date`): a class instance or function in a store's value is shared, and frozen while requests read it. A `derived()` store is computed when the server reads it, from the request's values.

## Islands side by side

Every island that imports a store shares its one value: a cart button in the header and a cart list in the page, with no common parent to pass it through. Each takes its own local name with `shared()`, and a write from either shows in both:

```tscl
// components/add-to-cart.tscl
<script lang="ts">
  import { cart, type Item } from '../stores/cart.ts'
  const { item } = defProps<{ item: Item }>()
  let items = shared(cart)
</script>
<button type="button" (click)="items = [...items, item]">Add {{ item.name }}</button>
```

The `cart-count` island above shows the new length at once. Islands share a store within one page; a full page load starts it again from its initial value.

## Sending a store to the browser {since=0.42.0}

The server renders a store from its initial value, so a store that holds something the server knows (who is signed in, how many items are in a cart, the visitor's locale) shows the initial value first, and the real one only once an island attaches and asks for it. To send the server's value instead, give the store a key:

```ts
// stores/signed-in.ts
import { state } from 'clarusjs/runtime'
export const signedIn = state<string | null>(null, { key: 'signed-in' })
```

```ts
// pages/account.load.ts
import { signedIn } from '../stores/signed-in.ts'
export function load({ locals }: { locals: { user?: { name: string } } }) {
  signedIn.set(locals.user?.name ?? null) // this request's value
  return {}
}
```

A keyed store's value set in a `load()`, a `<script server>` or a component's loader is that request's own, as for any store. With a key, `shared(signedIn)` renders it, and the page sends it in its data block (a `<script type="application/json" id="cl-data">`). In the browser the store starts from it, so the HTML is right from the first byte and stays right when islands attach. `initial` stays the value you wrote, and [`perPage()`](#one-page-at-a-time) resets to it.

- **Keys are names in the page:** each sent store needs its own. Two stores with one key, both set in one request, fail its render, naming the key.
- **Only what you set is sent:** a keyed store the request never set isn't in the block, and starts from its initial value.
- **The browser's value wins after the first page:** with fragment navigation, a store the browser already has keeps its own value when the next page arrives.
- **Sent means public:** the value is in the page's HTML. Send only what the page may show. A store without a key is never sent.
- **A store without a key renders its starting value:** in development, an island that renders one the request set gets a warning on the server that says to give it a key {since=0.43.0}.

<a href="/demos/page-data">See it on a server page</a>: a sent store, a seeded query and data two islands share.

## Keeping a store across page loads {since=0.42.0}

To remember a store between visits, wrap it in `persist()` from `clarusjs/persist`, where the store is made. The saved value comes back when the module loads, each change is written, and with `localStorage` a change in another tab shows here too:

```ts
// stores/cart.ts
import { state } from 'clarusjs/runtime'
import { persist } from 'clarusjs/persist'

export type Item = { id: string; name: string }
export const cart = persist(state<Item[]>([]), 'cart')
```

For a value the page's first paint depends on (a theme, a collapsed sidebar), keep it in a cookie. The browser sends it with each request, so the server renders the saved value and nothing flashes:

```ts
export const sidebar = persist(state({ open: true }), 'sidebar', { storage: 'cookie' })
```

[A counter kept in a cookie](/demos/persist) shows it: count, then reload the page. The number is in the server's HTML, before any JavaScript runs. (Reading the cookie needs a page the server renders for each request; a prerendered page has no request to read, and renders the initial value.)

- **The server sees only cookies.** With `localStorage` (the default) or `storage: 'session'`, the page's HTML shows the initial value, and the saved one appears when the islands attach.
- **Change the shape, raise the version.** `persist(store, key, { version: 2 })` drops a value saved by another version, so an old shape never reaches new code.
- **Only JSON.** A `Date` comes back as a string, and a `Map` or `Set` as `{}`. Treat what comes back as you would data from a request.
- **Other ways to share across tabs:** a `BroadcastChannel`, as the [session store](/guide/auth#a-session-store) does, sends a value without saving it.

Every option is in the [clarusjs/persist reference](/reference/persist).

## One page at a time {since=0.42.0}

A store lives as long as the document: with [fragment navigation](/guide/fragment-navigation) or the [client router](/guide/client-routes), a value set on one page is still there on the next. For state that belongs to a page (a filter, a selection, a wizard's step), wrap the store in `perPage()` from `clarusjs/navigation`: it goes back to its initial value each time another page is shown.

```ts
// stores/filter.ts
import { state } from 'clarusjs/runtime'
import { perPage } from 'clarusjs/navigation'

export const filter = perPage(state<'all' | 'open' | 'done'>('all'))
```

Count on both, go to another page, and come back: the first counter's store lives as long as the document; the second's starts again on each page.

<page-store-demo />

## One part of a store {since=0.26.0}

`lens(store, ...path)` is a signal for one part of a store. What reads it runs only when that part changes, and writing it sets a copy of the store's value along the path, so everything else keeps its identity. Give an island a local name for it with `shared()`, as for the store itself:

```tscl
// stores/cart.ts
import { state } from 'clarusjs/runtime'
export const cart = state({ lines: [{ name: 'Tea', qty: 1 }, { name: 'Milk', qty: 2 }] })

// components/tea-stepper.tscl
<script lang="ts">
  import { lens } from 'clarusjs/runtime'
  import { cart } from '../stores/cart.ts'
  let qty = shared(lens(cart, 'lines', 0, 'qty'))
</script>
<button type="button" (click)="qty++">One more tea ({{ qty }})</button>
```

<lens-stepper-demo />
<lens-total-demo />

The second island reads the whole cart, so it follows the stepper. In an island's own script, change the island's own state's parts directly instead (`cart.lines[0].qty++` on a `state()`): the compiler writes the copy, and `lens()` of the island's own state, or of its `shared()` name for a store, is a compile error. In a `.ts` module, `lens()` is how to write one part without spelling out the copy.

A store from another library (Zustand, Redux, RxJS, nanostores, XState, Preact signals) is shared the same way, through `from()`: see [External stores](/guide/external-stores).
