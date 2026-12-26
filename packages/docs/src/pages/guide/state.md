---
title: "State"
group: "Interactivity"
order: 2
description: "Reactive state and derived values in islands, starting from the server's values."
---

# State

<p class="td-lead"><code>state()</code> makes a value reactive and <code>derived()</code> computes from it. You read and write them as plain variables; the compiler rewrites <code>count++</code> into a signal update.</p>

```tscl :playground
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

<swap-states />

Change state in an event handler, a function or an `effect()`, never in the template: an expression in `{{ }}`, a binding, an `@if` condition or a `@for` list only reads. A write there (`{{ count++ }}`) would run at every render, and in an interactive component, again at every update, so it is a compile error. So is a handler that writes a `@for` row's item or `$index` (`(click)="row = 'x'"`): that changes the row's own copy, not the list, so change the list instead: `rows = rows.map((r, i) => (i === $index ? 'x' : r))`. A callback in the template, such as `[use]="(el) => (box = el)"`, runs later and may write.

## Arrays and objects: change them in place {since=0.26.0}

In an island's script and its event handlers, change a state's array or object as you would any other: `items.push(x)`, `form.name = 'a'`, `todos[i].done = true`, `delete form.draft`, a Map's `set()` or a Set's `add()`. The compiler writes each one as a copy along its path, set on the state, so the page updates:

```tscl :playground
<script>
  let todos = state([{ text: 'milk', done: false }])
  function add(text) {
    todos.push({ text, done: false })
  }
  function toggle(i) {
    todos[i].done = !todos[i].done
  }
</script>
```

<path-writes-demo />

- **Only the path is copied.** `todos[i].done = true` makes a new `todos` and a new `todos[i]`; every other item stays the same object, so a `@for` updates only that row.
- **Each change gives back what JavaScript would.** `const n = items.push(x)` is the new length, and `form.n++` is the old value.
- **A value taken out before the change keeps the old object.** After `const t = todos[0]; todos[0].done = true`, `t` still has the old `done`. Read `todos[0]` again for the new one.
- **The compiler sees only changes made through the state's own name, or a row's.** A change through another name (`const t = todos[0]; t.done = true`), in a `find()` or `forEach()` callback, or in a function imported from a `.ts` module updates nothing. In development, a state's arrays and plain objects are frozen, nested ones too, so such a change throws a `TypeError` where it's written; a production build leaves them as they are. Maps, Sets, Dates and class instances aren't frozen.
- **A `@for` row's item changed in a handler changes the list.** `(click)="todo.done = !todo.done"` in `@for (todo of todos; …)` is compiled as `todos[$index].done = …`. This needs the list to be a state or a path into one (in a nested `@for`, the outer loop names its index: `let i = $index`); for a list worked out in the template (`todos.filter(…)`), change the state it comes from.
- **An optional chain isn't compiled.** `form.tags?.push(x)` is a warning, with the copy to write instead.

Assigning a new value works too, and is what a `.ts` module (which the compiler doesn't rewrite) writes: `items.set([...items.get(), x])`. Two-way bindings such as `[(value)]="form.name"` write a copy as well.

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

No clone is needed: writing the state never reaches the parent's object, because assignments, changes in place and two-way bindings all write a new value (see above).

## Starting from the server's values

An island's state is rendered on the server first. Its values travel with the HTML, so the browser picks up exactly where the server left off: an initial value like `Date.now()` isn't computed a second time. Values can be plain JSON, `Date`, `Map`, `Set`, `BigInt` and `undefined`; functions and class instances can't be sent.

Since 0.42, large data is sent once per page. A prop or state value over 1 KB of JSON goes into the page's data block, a `<script type="application/json" id="cl-data">` at the end of the page (of its swap region, with [fragment navigation](/guide/fragment-navigation)), and every island given the same object refers to it there: two islands showing the same rows, an island inside another passing its rows on, a prop and the `state()` made from it. In the browser each island still gets its own copy, so changing one never changes another's. Small props stay on the island, as before.

The script itself runs in both places. Top-level code that changes state (`count++`, `items = [...items, extra]`) runs on the server, and again in the browser, which then goes back to the server's final values. A write therefore applies once, and derived values follow it on both sides. A write that depends on `browser` (or `typeof window`) is the browser's own and stays: `if (browser) canSpeak = 'speechSynthesis' in window`. Other top-level side effects, such as a `fetch` or a `console.log`, do run twice; put browser-only work under `if (browser)` or in an event handler. An `effect()` runs on the server too, once, while the page renders: guard browser-only work inside it with `if (browser)`.

::: warning Island props and state are public
They are written into the page so the browser can continue from them. Never put secrets in them. Reading server-only globals such as `process` in an island&#39;s script is a build error for this reason.
:::
