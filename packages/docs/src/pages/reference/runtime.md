---
title: "Runtime"
group: "APIs"
order: 1
description: "state, derived, shared, effect, batch, untrack, scope, onDispose, useId and browser: the exact contract of each, with usage."
---

# Runtime

<p class="td-lead">The functions you use in island scripts and stores, from <code>clarusjs/runtime</code>. For the how-to, see <a href="/guide/state">State</a> and <a href="/guide/events">Events</a>.</p>

```ts
import { state, derived, shared, lens, effect, batch, untrack, scope, onDispose, useId, browser } from 'clarusjs/runtime'
```

In an island's `<script>`, `state`, `derived`, `shared` and `effect` need no import (importing them works too), and the variables of the first three read and write as plain values (`count++`). In a `.ts` module, such as a store, you use `get()` and `set()`. The names `state`, `derived` and `shared` are the runtime's in a component's script: a script that binds one itself (a function, a variable, or an import from another module or under another name) and calls it, or binds `state` in a component with inputs, is a compile error at that name. Rename it, or import it under another name (`import { state as cartState } from './cart.ts'`).

## state()

```ts
state<T>(initial: T, options?: { key?: string }): Signal<T>
```

A reactive value. The template, effects and derived values that read it update when it changes.

### Parameters

- **`initial`**: the starting value. It's also what the server renders.
- **`options.key`** {since=0.42.0}: sends a store to the browser under this name. On the server, `shared()` renders the request's value, and a value the request set goes into the page's data block; in the browser, the store starts from it. See [Sending a store to the browser](/guide/stores#sending-a-store-to-the-browser).

### Returns

A `Signal<T>`: `get()`, `set(value)`, and `initial`.

### Caveats

- **Setting the same value** (by `Object.is`) does nothing.
- **Objects and arrays aren't deep-reactive.** Replace them (`items = [...items, x]`); don't mutate them in place.
- **A module-level `state()` is a store,** shared by every island that uses it through `shared()`. On the server, each request renders its `initial`; with a `key`, the request's value.

### Usage

**In an island:**

```tscl :playground
<script>
  let count = state(0)
</script>
<button (click)="count++">Clicked {{ count }} times</button>
```

**A store, in a module:**

```ts
// stores/cart.ts
export const items = state<string[]>([])
export const add = (item: string) => items.set([...items.get(), item])
```

## derived()

```ts
derived<T>(fn: () => T): ReadSignal<T>
```

A value computed from other signals, kept up to date as they change. Read-only.

### Caveats

- **It computes when made, then when read** after a signal it reads changed. One nothing reads isn't computed again.
- **An error `fn` throws is thrown where it's read,** as when it's made: `derived(() => JSON.parse(text))` with an empty `text` throws from the template or handler reading it, not from its declaration. It computes again once what it read changes.
- **Keep `fn` free of side effects.** For side effects, use `effect()`.

### Usage

```tscl :playground
<script>
  let price = state(20)
  let quantity = state(3)
  const total = derived(() => price * quantity)
</script>
<p>Total: {{ total }}</p>
```

## stable() {since=0.38.0}

```ts
stable<T>(fn: () => T, equals: (last: T, next: T) => boolean): () => T
```

Wraps a `derived()`'s function so that it keeps its last value while the new one is `equals` to it. `derived()` tells what reads it on any `!==` change, so a function that returns a fresh array or object with the same contents runs every reader again; with `stable()` they run only when `equals` says the value changed.

### Caveats

- **`equals(last, next)` is called from the second value on;** the first is kept as it is.
- **On the server it keeps nothing.** A derived is computed on each read there, and one made by a module serves every request, so `stable()` returns each value as computed.
- **A wrapper, not an option of `derived()`:** a page that doesn't import it pays nothing for it.

### Usage

```tscl :playground
<script>
  import { stable } from 'clarusjs/runtime'
  let items = state([{ id: 1, done: false }, { id: 2, done: false }])
  const sameIds = (a, b) => a.length == b.length && a.every((x, i) => x.id == b[i].id)
  const ids = derived(stable(() => items.map((x) => ({ id: x.id })), sameIds))
</script>
<button (click)="items = [{ ...items[0], done: !items[0].done }, items[1]]">Toggle the first</button>
<p>Ids: {{ ids.map((x) => x.id).join(', ') }}</p>
```

## shared()

```ts
shared<T>(store: Signal<T>): Signal<T>
```

In an island's script, gives a local name to a store (a module-level `state()`). Reads and writes go to the store, so every island using it stays in sync.

### Caveats

- **On the server** it renders a copy of the store's initial value, never a value another request set.
- **A `derived()` is no store:** it can't be written and has no initial value. Pass a `state()`, or a signal made with `from()`; `clarusjs check` reports anything else.

### Usage

```tscl
<script>
  import { todos } from '../stores/todos.ts'
  let items = shared(todos)
  function add(text) { items = [...items, text] }
</script>
```

## lens() {since=0.26.0}

```ts
lens<T, A extends keyof T, …>(signal: Signal<T>, a: A, …): Signal<T[A]…>
```

A signal for one part of a writable signal: a store, a `shared()` store, a model, or another lens. `get()` reads the part, and what reads it runs only when the part changes. `set()` sets a copy of the signal's value along the path (everything off the path keeps its identity), and setting the value the part already has writes nothing. `initial` is the part of the signal's initial value, so `shared(lens(…))` renders on the server as `shared()` does. The path is typed one step at a time, up to four steps; for a longer one, lens a lens (`lens(lens(s, 'a', 'b'), 'c', 'd')`).

### Caveats

- **Not for an island's own signals.** In an island's script, its `state()`s, models and `shared()` names are read as their values, so `lens()` of one is a compile error. Change a state's or a model's part directly (`count.items[0].qty = 2`), which the compiler writes as a copy; for a store, lens the store itself: `let qty = shared(lens(store, 'qty'))`.
- **A part that isn't there reads as `undefined`,** as `?.` would. Writing under it throws, as JavaScript does.
- **What's copied along the path:** arrays, Maps, Sets and plain objects. A Date or class instance on the path is changed in place (a copy would lose its private state), and an array keeps only its elements: an extra own property on it (`Object.assign([], { total })`) is dropped from the copy. Keep such a field in an object beside the array.
- **Each lens is a `derived()`:** cheap for the parts a page binds, but not one per row of a long list. A `@for` row already reads its own item.

### Usage

```ts
// stores/cart.ts
import { lens, state } from 'clarusjs/runtime'
export const cart = state({ lines: [{ name: 'Tea', qty: 1 }] })
export const teaQty = lens(cart, 'lines', 0, 'qty')
teaQty.set(2) // cart is now { lines: [{ name: 'Tea', qty: 2 }] }
```

## from() {since=0.26.0}

```ts
import { from } from 'clarusjs/interop'

from<T>(source: Source<T>, options?: { get?(): T; set?(value: T): void; initial?: T }): Signal<T>
```

Turns a store from another library into a signal, for `shared()`: `let n = shared(from(store, { get, set }))`. `source` is an object with `subscribe(listener)` that returns a stop function or `{ unsubscribe }` (the type `Unsubscribe` {since=0.48.0}), or a function `(set) => stop`. See [External stores](/guide/external-stores) for each library.

- `get()` reads the store's value: when `from()` is called, and on each change (whatever the store passes its listeners).
- `set(value)` writes to the store; the signal then takes what `get()` reads. Without `set`, a write changes the signal only, until the store's next change.
- `initial` is the value before the store first calls back, when there's no `get`.

### Caveats

- **On the server** it never subscribes: its value is what `get()` read (or `initial`).
- **In the browser** it subscribes, and unsubscribes when its scope ends (an island leaving the page). Made in a module, it stays subscribed for the page's life.
- **A store that calls its listeners when they subscribe**, or that echoes a write back, changes nothing when the value is the same (`Object.is`).
- **A change is a new value.** A store updated in place that notifies with the same object (a Svelte store's `update((o) => { o.n++; return o })`) changes nothing, as for any signal: update it with a new object (`update((o) => ({ ...o, n: o.n + 1 }))`), or have `get()` return a new one (`get: () => ({ ...store.getState() })`) {since=0.43.1}.
- **Its values stay the library's**: `from()` never freezes them in development, as `state()` does its own {since=0.43.1}.
- **An effect that throws on a change is reported** (`reportError`), not thrown into the store's listener loop: the store's other listeners still run {since=0.43.1}.

## effect()

```ts
effect(fn: () => void | (() => void)): () => void
```

Runs `fn` now, and again whenever a signal it read changes. A function `fn` returns is its cleanup: it runs before the next run and when the effect stops, so a timer, a listener or a subscription the run started ends with it. Signals the cleanup reads aren't followed.

What a run creates is that run's own {since=0.26.0}: an `effect()`, a `scope()` or an `onDispose()` inside `fn` is undone before the next run and when the effect stops, so effects nested in an effect don't pile up. An effect, or an `onDispose()`, started in an event handler belongs to the handler's island, or to the `@if` branch or `@for` row the handler is in, and ends with it. After an `await` in a handler there is no owner any more: wrap that work in `scope()` and keep its dispose.

Start a watcher or two, tick, then close the panel: the watchers end with it.

<owned-effects-demo />

### Returns

A function that stops it. In an island it stops by itself when the island leaves the page.

### Caveats

- **Only signals read in its last run count.** A signal read only in a branch that didn't run isn't followed.
- **It runs on the server too,** once, when the script runs. Put browser-only work under `if (browser)`. `clarusjs check` reports a browser-only global read outside it ([CL0099](/errors/CL0099)).
- **What a later run creates belongs to no scope.** An effect, `scope()` or `onDispose` made inside its first run stops with the island, as the effect does; one made inside a run after that doesn't, whatever was running when the signal changed. Create effects in the script, or stop them in the cleanup.

### Usage

```ts
effect(() => {
  document.title = `${unread.get()} new messages`
})
```

A cleanup: the interval restarts at the new delay, and stops when the island leaves the page.

```ts
effect(() => {
  const timer = setInterval(tick, delay.get())
  return () => clearInterval(timer)
})
```

## batch()

```ts
batch<T>(fn: () => T): T
```

Runs `fn`, then the effects its writes affect, once each. They never see some of its writes without the others. Returns what `fn` returns {since=0.26.0}. Inside one already (a nested `batch()`, or an island's event handler, which runs in one), `fn` runs as part of it. A state written and written back before the batch ends (`a = 1; a = 0`) is no change: what reads it doesn't run {since=0.26.0}.

### Usage

```ts
batch(() => {
  first.set('Ada')
  last.set('Lovelace')
}) // an effect reading both runs once, with both names

const saved = batch(() => {
  items.set([...items.get(), item])
  return items.get().length
}) // the new length, once the effects have run
```

## tick() {since=0.27.0}

```ts
tick(): Promise<void>
```

Resolves once the writes made so far are on the page. An island's event handlers update the page after they all return, so a handler that changes state and then calls a method on what that state shows (`focus()`, `scrollIntoView()`, `showModal()`, `select()`) awaits `tick()` first: until then, the element is as it was (still `inert`, `hidden` or `disabled`, or not inserted yet), and the call does nothing.

### Usage

```ts
async function close() {
  open = false // takes [inert] off the trigger
  await tick()
  trigger.focus()
}
```

In a test, the same: write state, `await tick()`, then check the page.

### Caveats

- **Only an event handler and [batch()](#batch) need it.** A write anywhere else (a timer, a fetch's callback, code after an `await` in a handler) is on the page when `set()` returns. Inside `batch(() => …)` it isn't: the page updates once, when `batch()` returns, so do DOM work after it (or `await tick()`).
- **It waits for this update, not for data.** Content a request will bring isn't on the page after `tick()`; wait for the request, then `tick()` if a handler wrote it.

### Use something else when

- **The code should rerun when state changes:** an [effect()](#effect) does, wherever the write comes from. It can run before the page's own bindings for that write, so for DOM work in it, `await tick()` first.
- **The work belongs to an element whenever it appears** (focus it, measure it, start a widget on it): a [`[use]`](/guide/events#on-an-element-use) function runs each time its element goes on the page, from any write, and its cleanup when it goes.

## untrack()

```ts
untrack<T>(fn: () => T): T
```

Reads signals without making the running effect, or template expression, depend on them.

### Usage

```ts
effect(() => {
  log(query.get(), untrack(() => page.get())) // runs again when query changes, not page
})
```

## scope()

```ts
scope(fn: () => void): () => void
```

Runs `fn`. Everything it creates (effects, `onDispose` cleanups, nested scopes) is undone by the function it returns. An island's script already runs in one, as do each `@if` branch and `@for` row.

### Caveats

- **A cleanup that throws doesn't stop the others.** Disposing runs every cleanup, then rethrows the first error; later ones are logged (`console.error`). If `fn` itself throws, what it created is undone and its error is the one thrown.

### Usage

```ts
const stop = scope(() => {
  effect(() => console.log(count.get()))
})
stop() // the effect stops
```

## onDispose()

```ts
onDispose(fn: () => void): void
```

Runs `fn` when the enclosing scope is disposed: an island leaving the page, or an `@if` branch or `@for` row going away. Outside a scope it does nothing.

### Usage

```ts
if (browser) {
  const timer = setInterval(tick, 1000)
  onDispose(() => clearInterval(timer))
}
```

## useId() {since=0.28.0}

```ts
useId(): string
```

An id unique on the page, to tie elements together: `<label for>` and `<input id>`, `aria-describedby`, `aria-controls`, an SVG `<defs>` reference. See [Ids for labels and ARIA](/guide/accessibility#ids-for-labels-and-aria).

### Returns

On the server, `cl-<page>-0`, `cl-<page>-1`… counted per request after a prefix made from the page's URL (path and query), so a page renders the same ids as long as its render order and its `useId()` calls stay the same (a component shown on one request and not the next shifts the ids after it). Inside a `data-cl-persist` element (or a component written with `data-cl-persist`), ids come from that element's own space, made from its key, and inside the `data-cl-swap` region from the page's region space (`cl-<page>-r0`…), each counted on its own. The prefixes are 53-bit hashes, so two pages can share ids, though only rarely: about 1 in 180 million for a 10,000-page site. In the browser, and on the server with no request in flight (a direct `render()` in a test), `cl-b0`, `cl-b1`…

### Caveats

- Call it at the top level of a script, `const id = useId()`. An island sends those ids to the browser with its state, and attach reuses them; a call anywhere else makes a new id each time it runs.
- A script that only makes ids this way (and declares props) is not an island: the component ships nothing.
- **Ids stay unique across fragment swaps.** A swap keeps `data-cl-persist` elements, and layout content outside the swapped region, with the ids they were rendered with. Ids made inside a persisted element come from its key's space, and the region's content from the page's region space, so the next page's content never reuses a kept id, even after coming back to a page whose render has changed (a field shown now that wasn't before). This holds for ids made inside the kept content: an id made outside a persisted element and used inside it (a script's `useId()` used in that component's own `data-cl-persist` element) is the page's; make it in a component placed inside the element, or write `data-cl-persist` on the component's tag.

### Usage

```tscl
<script lang="ts">
  import { useId } from 'clarusjs/runtime'
  const id = useId()
</script>
<div>
  <label [for]="id">Name</label>
  <input [id]="id" [aria-describedby]="id + '-hint'" />
  <small [id]="id + '-hint'">As on your passport.</small>
</div>
```

## When cleanups run

Everything an island starts in the browser (a timer, a listener, a subscription) needs stopping when what started it goes. Four ways, each tied to something:

| Cleanup | Runs |
|---|---|
| [`onDispose(fn)`](#ondispose) | when the scope it was called in ends: the island leaves the page, or the `@if` branch or `@for` row it's in goes away |
| the function [`effect()`](#effect)'s callback returns | before each re-run, and when the effect stops |
| [`effect()`](#effect)'s stop function, as returned | when you call it; an effect also stops by itself with its scope (as `onDispose`) |
| the function a [`[use]`](/guide/events#on-an-element-use) returns | when its element goes: its `@if` branch closes, its `@for` row is removed, or the island leaves |
| [`scope(fn)`](#scope)'s returned function | when you call it: it undoes everything created inside (effects, `onDispose` cleanups, nested scopes) |

An island's script already runs in a scope, as does each `@if` branch and `@for` row, so in a component you rarely call `scope()` yourself: `onDispose`, effects and `[use]` are undone with the part of the page they belong to.

## defProps() {since=0.25.0}

::: tip Renamed in 0.25
`defProps()`, `defModel()`, `defEvents()` and `defContext()` (`defAttrs()` came later, in 0.41) were `props()`, `model()`, `events()` and `context()` from 0.20 until 0.25: on clarusjs 0.24 or older, a `defProps()` call isn't compiled away, and fails with "Cannot find name 'defProps'" in `clarusjs check` and "defProps is not defined" when the page renders. Upgrade clarusjs, or use the old names there. Since 0.38 the old names are a compile error that names the new one (the [`deprecated-factory`](/guide/lint#rules) rule fixes them); `clarusjs migrate` renames the calls.
:::

```ts
defProps<T>(defaults?: () => Partial<T>): Readonly<T>
```

The component's inputs, declared in a `<script lang="ts">`: one per member of `T`, with its type and JSDoc. The same as an `@input` line per member. In a plain `<script>`, `T` is the JSDoc `@type` above the statement ([In JavaScript](/guide/inputs#in-javascript)).

### Parameters

- **`T`**: an object type, written inline or declared in the script (an interface or a type alias). The compiler reads its members. Destructured, `T` may be imported too {since=0.38.0}: see Caveats.
- **`defaults`**: a function returning defaults for the optional members.

### Returns

The inputs, read as `props.name`. They stay up to date when the parent passes new values.

Or destructure them by name: `const { name, size = 'sm' } = defProps<Props>()`. The names stay up to date too (the compiler binds them, as it does an `@input`'s), and a default in the pattern counts like one from the callback.

### Caveats

- **An imported `T` is read only destructured** {since=0.38.0}: the compiler reads this file only, so `const { title, done = false } = defProps<Task>()` takes the prop names from the pattern, and each is typed as the import's member (`Task['title']`), so `clarusjs check` reports a name `Task` lacks and a wrong value from a parent. Not destructured (`const props = defProps<Task>()`), an imported type is an error that says what to write instead. A name the pattern leaves out isn't a prop, even when `Task` has it.
- **Defaults are for optional members only.** A default for a required prop, or for one that doesn't exist, is an error, as is a default given both in the pattern and in the callback.
- **Destructuring:** each name is the prop's own: renaming (`{ label: text }`) and `...rest` are errors.
- **A compile-time declaration:** the call itself is removed; there is no `props` function at runtime.

### Usage

```tscl
<script lang="ts">
  interface Props {
    /** The person's name. */
    name: string
    age?: number
  }
  const props = defProps<Props>(() => ({ age: 0 }))
</script>
<p>{{ props.name }} ({{ props.age }})</p>
```

## defModel() {since=0.25.0}

```ts
defModel<T>(fallback?: () => T, options?: { get?(value: T): T; set?(value: T): T }): T
```

A two-way input, named like the variable: `let open = defModel<boolean>(() => false)` is the model `open`, which a parent binds with `[(open)]`. Assigning to it updates the parent. The same as `@model open: boolean = false`.

### Options {since=0.38.0}

- **`get(value)`:** what the component reads, from the parent's value or its own. It runs on the server too, so the first HTML shows it.
- **`set(value)`:** what an assignment keeps. The component stores it and sends it to the parent. One that throws writes nothing, and its error is reported.

A component shows the same value whether a parent binds it or not: what it reads is always `get()` of what was kept.

### Caveats

- **Declare it with `let`:** it's written to.
- **`get` and `set` run before the script,** as the model is made: they can use imports and constants written in them, not a `let`, `const` or class the script declares, nor a function of the script's that reads one (a compile error says so).
- **An assignment goes through `set` and `get`** wherever it's written, the script's first lines and a field changed in place (`cart.n = 2`) included: the server keeps the model as the browser does, so its first render shows what the browser will.
- **No fallback:** `defModel<number>(undefined, { get, set })` keeps the model required.

### Usage

```tscl
<script lang="ts">
  let open = defModel<boolean>(() => false)
</script>
<button (click)="open = !open">{{ open ? 'Hide' : 'Show' }}</button>
```

A quantity that never reads below zero, and is kept rounded up to 10:

```tscl
<script lang="ts">
  let count = defModel<number>(() => 0, {
    get: (v) => Math.max(0, v),
    set(v) {
      if (v > 10) throw new RangeError('at most 10')
      return Math.round(v)
    },
  })
</script>
<button type="button" (click)="count = count + 1">{{ count }}</button>
```

Bound to a parent that holds -3: the quantity reads 0, an assignment keeps a whole number, and one past 10 is refused, so the parent keeps what it had.

<model-options-demo />

## defEvents() {since=0.25.0}

```ts
defEvents<T>(): (name: keyof T, value: T[keyof T]) => boolean
```

The events the component sends its parent, one per member of `T` (`name: Type`). The same as an `@event` line per member. Send one with `emit('name', value)`.

### Caveats

- **The variable is `emit`.**
- **`T` is written inline or declared in the script,** like `defProps()`'s.

### Usage

```tscl
<script lang="ts">
  const emit = defEvents<{ pick: string; close: void }>()
</script>
<button (click)="emit('pick', 'a')">A</button>
```

## defContext() {since=0.25.0}

```ts
defContext<T>(key: ContextKey<T> & { public: true }, fallback?: () => T): T
```

A value a component around this one provides, read through a [typed key](#contextkey). Without a fallback, a missing provider is an error that names the context.

### Caveats

- **In an island, the key must be public.** An island's context is written into the page, so an island reads it only through a key made with `{ public: true }`. A static component (one whose script only declares: types, `defProps()`, `defContext()`) reads any key, public or not, as does one without a script (`@context`).
- **The value at render.** An island gets the value it was rendered with, sent with its props. If a providing island changes it later in the browser, the reading island keeps the value it started with.

### Usage

```tscl
<script lang="ts">
  import { themeKey } from '../context.ts'
  const theme = defContext(themeKey, () => 'light')
</script>
<p [class]="theme">…</p>
```

## defAttrs() {since=0.41.0}

```ts
defAttrs<T = unknown>(): Readonly<Record<string, any>>
```

The attributes a parent passes to this component, for it to place with `[...]` instead of on its root: `const attrs = defAttrs<'input'>()`, then `<input [...]="attrs" />`. Every name on the parent's tag that isn't a prop passes, attribute values only (since 1.0). `T` is for `clarusjs check`, which types the result by it instead of the record above: a tag (`'input'`), an element type (`HTMLInputElement`), or any type, aliased or imported (`HTMLInputElement & { subs: number }`); it types the parent's tag and the variable. Compiled away; one per component, not with `@extends` or `@attrs` (its form without a script, placed with `$attrs`). In an island it follows a parent's re-render. See [Placing passed attributes](/guide/components#placing-passed-attributes-defattrs).

## provide() {since=0.15.0}

```ts
provide<T>(key: string | ContextKey<T>, value: T): void
```

Provides a value to every component inside this one, in a component's script. A component reads it with `@context name` (by name) or `defContext(key)` (by typed key). It's read when a child renders, so children see current values.

### Caveats

- **The key is a string literal (a name) or a typed key** from `contextKey()`. With a typed key, a value of another type is a type error.
- **`provide` is reserved** in a script: declaring or importing your own is an error.

### Usage

```tscl
<script lang="ts">
  import { themeKey } from '../context.ts'
  provide(themeKey, 'dark')
</script>
<slot />
```

## contextKey() {since=0.20.0}

```ts
contextKey<T>(name: string, options?: { public?: boolean }): ContextKey<T>
```

A typed context key: one name and one type for the components that provide a value and those that read it. Export it from a `.ts` module both import.

### Parameters

- **`name`**: the context's name (what `@context name` reads).
- **`options.public`**: `true` lets islands read it. Their context is written into the page's HTML, so this says the value may be public.

### Usage

```ts
// src/context.ts
import { contextKey } from 'clarusjs/runtime'
export const themeKey = contextKey<'light' | 'dark'>('theme', { public: true })
export const sessionKey = contextKey<Session>('session') // read only by components without a script
```

## app {since=0.34.0}

```ts
const app: App
```

The values [plugins provide to the browser](/reference/plugins#provide), each made on first read and kept for the page. Read them where browser code runs: an event handler, or under `if (browser)` (an effect too: effects also run in the server render, so guard it, `if (browser) effect(() => app.analytics.track('view'))`). The server render reading one is an error (`app.analytics is a browser value: …`): load the data and pass it as a prop instead.

```ts
import { app } from 'clarusjs/runtime'
const buy = () => app.analytics.track('buy')
```

## browser

```ts
const browser: boolean
```

`true` in the browser, `false` on the server. A component's script runs in both: the server renders it, then the browser attaches it. Code that needs the DOM, timers that keep running, or listeners on `window` goes under `if (browser) { … }`.

### Caveats

- **A runtime that defines `window` without `document`** (some server runtimes do) counts as the server.

`render()`, for rendering a view to HTML in server code, is in the [Server reference](/reference/server#render).

## attrValue() {since=0.18.0}

```ts
attrValue(name: string, value: unknown, tag?: string): string | true | null
```

What a value becomes as the attribute `name`: `null` removes it, `true` makes it a bare boolean attribute (`"true"` on an `aria-*` attribute), and a string is its value. URL attributes (`href`, `src` and the rest) are checked as templates check them: a relative URL or a safe scheme (`http`, `https`, `mailto`, `tel`) passes, and anything else becomes `UNSAFE_URL` (`about:invalid#unsafe`). Attributes that load an image (`src`, `srcset`, `poster`) also take a raster `data:image/…` URL (PNG, GIF, JPEG, WebP, AVIF, BMP) and a `blob:` URL (a preview of a picked file): an image can't run script. `href` refuses both. It's for code that writes attributes itself, such as [`@clarusjs/editor`](/guide/editor-composer) rendering stored content.

```ts
import { attrValue, UNSAFE_URL } from 'clarusjs/runtime'
attrValue('href', 'javascript:alert(1)') === UNSAFE_URL // true
```

## classValue() {since=0.13.0}

```ts
classValue(value: unknown): string
```

A `class` value from a string (as written), an object (its keys whose values are truthy) or an array (flattened, falsy entries left out), as [clsx](https://github.com/lukeed/clsx) does. Each class appears once, with single spaces between. It's what templates use for `[class]` and `[class.name]` ([Attributes](/guide/attributes#class)), for code that builds a class itself.

```ts
import { classValue } from 'clarusjs/runtime'
classValue(['card', wide && 'card-wide', { active: true, muted: false }]) // 'card card-wide active' when wide
```

## styleValue() {since=0.13.0}

```ts
styleValue(value: unknown): string
```

A `style` value from a string (as written), an object or an array of those. An object's camelCase keys become kebab-case (`fontSize` → `font-size`), custom properties (`--accent`) stay as written, `null`, `undefined`, `false` and `''` leave a property out, and no units are added. Each declaration ends with `;`. It's what templates use for `[style]` and `[style.prop]` ([Attributes](/guide/attributes#style)).

```ts
import { styleValue } from 'clarusjs/runtime'
styleValue({ fontSize: '2em', '--accent': 'teal', color: null }) // 'font-size: 2em; --accent: teal;'
```

### Caveats

- **A value that could reach past its place is left out**, on the server and in the browser {since=0.43.1}: an object's value with a `;`, and a string or value with `{`, `}`, a comment, a `\` escape, an unpaired quote or parenthesis, or a `url()` the URL check refuses (see [`attrValue()`](#attrvalue)).

## Types

Types these entry points export for your own code to use, beside the ones above. Your editor shows each one's full shape.

| Type | From | What it is |
|---|---|---|
| `BrowserMakers` | `clarusjs/runtime` | A browser maker module's default export: each key's maker, run on first read of `app.<key>` in the browser, with `env` (the build's `import.meta.env`, as Vite gives it). |
| `PublicContextKey` | `clarusjs/runtime` | A context key islands may read, from `contextKey(name, { public: true })`: its value is written into the page. Interfaces, not type aliases or intersections, so editors show both keys by name. |
| `FromOptions` | `clarusjs/interop` | Options for `from()`: `get` reads the store, `set` writes it, `initial` is the value before it first calls back. |
| `ContextKey` | `clarusjs/runtime` | A context's name with its value's type (type checking only): provide with it, `provide(tabsKey, { value })`, and read with it, `defContext(tabsKey)`; a value of another shape is a type error on either side. |
| `ReadSignal` | `clarusjs/runtime` | A value to read, not write: what `derived()` gives. |
