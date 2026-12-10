---
title: "State"
group: "Interactivity"
order: 2
description: "Reactive state and derived values in islands, starting from the server's values."
---

# State

<p class="lead"><code>state()</code> makes a value reactive and <code>derived()</code> computes from it. You read and write them as plain variables; the compiler rewrites <code>count++</code> into a signal update.</p>

```tscl
<script>
  let count = state(0)
  const double = derived(() => count * 2)
</script>

<button (click)="count++">{{ count }} × 2 = {{ double }}</button>
```

A plain `let` isn't state: change it in a function or a handler and the page keeps showing its first value. The [`non-reactive-update`](/guide/lint#rules) lint rule points this out with the line to write (`let count = state(0)`).

Destructuring writes each state it names: `[a, b] = [b, a]` swaps two states, and `({ name, age } = profile)` sets both. A default in the pattern sees what the pattern has assigned before it, as in JavaScript: `({ a, c = a } = p)` gives `c` the new `a`.

```tscl
<button type="button" (click)="[left, right] = [right, left]">Swap</button>
```

<swapStates />

Change state in an event handler, a function or an `effect()`, never in the template: an expression in `{{ }}`, a binding, an `@if` condition or a `@for` list only reads. A write there (`{{ count++ }}`) would run at every render, and in an interactive component, again at every update, so it is a compile error. So is a handler that writes a `@for` row's item or `$index` (`(click)="row = 'x'"`): that changes the row's own copy, not the list, so change the list instead: `rows = rows.map((r, i) => (i === $index ? 'x' : r))`. A callback in the template, such as `[use]="(el) => (box = el)"`, runs later and may write.

## Arrays and objects: assign a new value

A signal updates the page when it is assigned. Changing the value inside it, as `items.push(x)` or `form.name = 'a'` do, assigns nothing, so nothing updates. In development {since=0.26.0}, a state's arrays and plain objects are frozen, nested ones too, so such a change throws a `TypeError` where it's written instead of leaving the page behind; a production build leaves them as they are. Maps, Sets, Dates and class instances aren't frozen. Assign a new array or object instead:

```tscl
<script>
  let items = state(['milk'])
  let form = state({ name: '', plan: 'free' })
  function add(item) {
    items = [...items, item] // not items.push(item)
  }
  function rename(name) {
    form = { ...form, name } // not form.name = name
  }
</script>
```

`toSorted()`, `toReversed()` and `toSpliced()` return new arrays where `sort()`, `reverse()` and `splice()` change one; for a `Map` or `Set`, copy it first (`new Map(m).set(k, v)`). The compiler warns about changes in place, in scripts and in event handlers, with the line to write instead. Two-way bindings such as `[(value)]="form.name"` already write a copy.

## Editing a copy of an input {since=0.25.0}

An island's inputs are read-only: a parent's object isn't the child's to change. To edit what the parent passed (a form seeded from a row), start a state from it and name its type:

```tscl
<script lang="ts">
  type Row = { name: string; tags: string[] }
  const { initial } = defProps<{ initial: Row }>()
  let row = state<Row>(initial)   // writable; state(initial) alone stays read-only
</script>

<input [(value)]="row.name" />
```

No clone is needed: writing the state never reaches the parent's object, because assignments and two-way bindings write a new value (see above), and a change in place is a warning.

## Starting from the server's values

An island's state is rendered on the server first. Its values travel with the HTML, so the browser picks up exactly where the server left off: an initial value like `Date.now()` isn't computed a second time. Values can be plain JSON, `Date`, `Map`, `Set`, `BigInt` and `undefined`; functions and class instances can't be sent.

The script itself runs in both places. Top-level code that changes state (`count++`, `items = [...items, extra]`) runs on the server, and again in the browser, which then goes back to the server's final values. A write therefore applies once, and derived values follow it on both sides. A write that depends on `browser` (or `typeof window`) is the browser's own and stays: `if (browser) canSpeak = 'speechSynthesis' in window`. Other top-level side effects, such as a `fetch` or a `console.log`, do run twice; put browser-only work under `if (browser)` or in an event handler. An `effect()` runs on the server too, once, while the page renders: guard browser-only work inside it with `if (browser)`.

::: warning Island props and state are public
They are written into the page so the browser can continue from them. Never put secrets in them. Reading server-only globals such as `process` in an island&#39;s script is a build error for this reason.
:::
