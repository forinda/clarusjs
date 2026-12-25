---
title: "External stores"
group: "Interactivity"
order: 3
description: "Use Zustand, Redux, RxJS, nanostores, XState or Preact signals in islands: from() turns a store into a signal shared() reads."
---

# External stores

<p class="td-lead">A store from another library (Zustand, Redux, RxJS, nanostores, XState, Preact signals) becomes a clarusjs signal with <code>from()</code> from <code>clarusjs/interop</code>. Give it a local name with <code>shared()</code>, as you would a <a href="/guide/stores">shared store</a>, and the island reads and writes it as a plain variable.</p>

```tscl
<script lang="ts">
  import { from } from 'clarusjs/interop'
  import { counter } from '../stores/counter.ts' // a Zustand store
  let n = shared(from(counter, { get: () => counter.getState().n, set: (n) => counter.setState({ n }) }))
</script>
<button type="button" (click)="n++">Clicked {{ n }} times</button>
```

Both buttons below use one store with Zustand's contract. Click one and both update; leave the page and come back, and they show the store's value, not the server's.

<external-counter />
<external-counter />

Read straight in an island's template (`{{ counter.getState().n }}`), a store shows the value it had on the server and never updates: nothing subscribes to it. The `foreign-store` [lint rule](/guide/lint#rules) points that out.

`from(source, options)` takes:

- `get()`: reads the store's value. It runs when `from()` is called (that's the value the server renders, and the one an island starts from) and again on each change, whatever the store passes to its listeners.
- `set(value)`: writes a value to the store, for `n = 5` in the island. The signal then takes what the store made of it. Without `set`, a write changes the signal only, until the store's next change.
- `initial`: the value before the store first calls back, for a source without `get`.

The source is an object with `subscribe(listener)`, returning a stop function or `{ unsubscribe }`, or a function `(set) => stop` that calls `set` with each new value. In the browser `from()` subscribes; in an island's script it unsubscribes when the island leaves the page, and in a module it follows the store for the page's life. The server never subscribes.

## Libraries

Zustand (`zustand/vanilla`): listeners get the state, `getState()` reads it, `setState()` writes it.

```ts
let n = shared(from(counter, { get: () => counter.getState().n, set: (n) => counter.setState({ n }) }))
```

Redux: listeners get nothing, so `get` reads the state. Change it with `dispatch()`, not a write.

```ts
let count = shared(from(store, { get: () => store.getState().count }))
// <button (click)="store.dispatch({ type: 'increment' })">
```

RxJS: a `BehaviorSubject` has a value now; another observable needs `initial`.

```ts
let theme = shared(from(theme$, { get: () => theme$.getValue(), set: (t) => theme$.next(t) }))
let clicks = shared(from(clicks$, { initial: 0 }))
```

nanostores:

```ts
let count = shared(from($count, { get: () => $count.get(), set: (v) => $count.set(v) }))
```

XState: an actor's snapshot, changed by sending events.

```ts
let mode = shared(from(actor, { get: () => actor.getSnapshot().value }))
// <button (click)="actor.send({ type: 'toggle' })">
```

Preact signals (`@preact/signals-core`): read with `peek()`, so the read isn't tracked by Preact.

```ts
let count = shared(from(counter, { get: () => counter.peek(), set: (v) => (counter.value = v) }))
```

A browser source with no store, as a function: here, whether the window is wide. The server renders `initial`.

```ts
let wide = shared(from<boolean>((set) => {
  const query = matchMedia('(min-width: 40rem)')
  const update = () => set(query.matches)
  update()
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}, { initial: false }))
```

## In a module

A `from()` made in a `.ts` module is one signal for every island on the page, with one subscription. Islands use it with `shared()`:

```ts
// stores/theme.ts
import { from } from 'clarusjs/interop'
export const theme = from(theme$, { get: () => theme$.getValue(), set: (t) => theme$.next(t) })
```

```tscl
<script>
  import { theme as store } from '../stores/theme.ts'
  let theme = shared(store)
</script>
```

On the server, the island renders the value `get()` read when the module loaded; one made in the island's script reads it on every render.

## Pitfalls

::: warning Not state(store.get())
`let n = state(counter.getState().n)` renders, but an island's state travels with its HTML, and the browser starts from the server's value instead of reading the store again. A store that doesn't call its listeners when they subscribe (Zustand, Redux) then shows that value until its next change: after a [fragment navigation](/guide/fragment-navigation), when an island [attaches late](/guide/lazy-attach), or when the store was restored from `localStorage`. `shared(from(…))` reads the store when the island attaches.
:::

::: warning Not the store in the template
`{{ counter.getState().n }}`, `{{ count.value }}` (Preact) or `{{ $count.get() }}` render once and never update: a template follows clarusjs signals only, and nothing tells it the store changed. Read the store through `from()`.
:::

A store made in a module on the server is one object for every request, unlike a clarusjs `state()` store, which each request gets its own copy of. Don't write a visitor's data into it on the server. What `get()` returns on the server is copied into the page, so keep it plain data.
