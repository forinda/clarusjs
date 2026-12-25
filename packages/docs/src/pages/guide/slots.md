---
title: "Slots"
group: "Templates"
order: 7
description: "Wrap content with <slot />, named slots and fallback content, and slots that pass data to their content."
---

# Slots

<p class="td-lead">A component can wrap content: whatever you put between its tags renders at its <code>&lt;slot /&gt;</code>.</p>

```tscl
{{-- components/card.tscl --}}
<section class="card"><slot /></section>

{{-- a page --}}
<card><p>Inside the card.</p></card>
```

The content belongs to the page that writes it, so its holes read the page's inputs. This is how [layouts](/guide/layouts) work: this site's layout is a component, and every page wraps its content in it.

## Named slots

Give slots names, and fill them from the parent with `@slot('name') { … }`; everything else goes to the default slot. Content inside a `<slot>` is the fallback, shown when nothing fills it.

```tscl
{{-- components/panel.tscl --}}
<section>
  <header><slot name="head">Untitled</slot></header>
  <slot />
</section>

{{-- a page --}}
<panel>
  @slot('head') { <h2>Settings</h2> }
  <p>Everything else is the default slot.</p>
</panel>
```

## Slots that pass data

A component can hand data to the content filling a slot. A list renders its rows, and lets the page decide what each row looks like:

```tscl
{{-- components/item-list.tscl --}}
<script lang="ts">
  const { items } = defProps<{ items: { id: string; label: string }[] }>()
</script>
<ul>
  @for (item of items; track item.id) {
    <li><slot name="row" [item]="item" [index]="$index">{{ item.label }}</slot></li>
  }
</ul>

{{-- a page --}}
<item-list [items]="steps">
  @slot('row', { item, index }) {
    <strong>{{ index + 1 }}.</strong> {{ item.label }}
  }
</item-list>
```

- **The component passes values** with bindings on `<slot>`: `[item]="item"`, `[label]="'Total'"`. The slot's own content is still the fallback, shown when nothing fills it, and it can use the same values.
- **The fill names them** after the slot's name, like a function's parameter: `{ item, index }`, `{ item: step }` to rename, `{ item, note = '' }` for a default, or `props` for all of them. They're the fill's own; the page's other names are there too.
- **The default slot** passes data the same way: `<slot [item]="item" />`, filled by `@slot('default', { item }) { … }`.
- **A fill that takes nothing** works as before, even on a slot that passes data.

<slots-demo />

`clarusjs check` checks the values where the component passes them, and since 0.17.0 types the names a fill receives by them: `item.nmae` in the fill above is an error, and so is a name the slot doesn't pass, unless it has a default (`note = ''`).

Inside an [island](/guide/islands), a fill that receives data shows it: the island renders the component again, fill included, when what they read changes. Handlers and bindings in such a fill (`(click)`, `[(value)]`, `[use]`) aren't supported yet, and the compiler says so at their place: put them outside the `@slot`, or render that component outside the island.

<slots-island-demo />

## Slots in an island

An [island](/guide/islands) wraps content too: a tab list or a menu keeps its state and handlers, and the page writes what goes inside.

```tscl
{{-- components/disclosure.tscl --}}
<script>
  let open = state(false)
</script>
<button (click)="open = !open" [aria-expanded]="open">More</button>
<div [hidden]="!open"><slot /></div>
```

The server renders the content once, in the page's scope; the browser never re-renders it, and the island wires its own parts around it. So in an island:

- **A `<slot />` sits outside `@if`, `@for` and `@await`** (an `@if` on `$slots` alone is the exception), and outside content it gives a child component: the browser re-renders those, and the content only exists on the server. Show and hide it with an attribute instead, like `[hidden]` above.
- **A slot passes no data.**
- **Fallback content is fixed** {since=0.38.0}: `<slot><p>Nothing here yet</p></slot>` shows when nothing fills the slot. The server picks it, as it renders a fill, so it holds plain content only: no state, inputs or events. For fallback that changes, put it beside the slot: `@if (!$slots.default) { <p>{{ count }} items</p> }` (see [Is a slot filled?](#is-a-slot-filled)).
- **The content can come from anywhere,** another island included: its holes and handlers stay that island's, and the receiving island wires only its own. In the HTML, the content sits between `<!--[s-->` and `<!--]s-->`.

Each is an error that names the place.

## Is a slot filled?

`$slots` says which of a component's slots were given content, one boolean per slot: `$slots.default`, `$slots.actions`. Use it for markup that only makes sense around content, like a wrapper, a rule or a heading.

```tscl
{{-- components/notice-box.tscl --}}
<script lang="ts">
  const { label } = defProps<{ label: string }>()
  let open = state(true)
</script>
<section role="region" [aria-label]="label" [hidden]="!open">
  <slot />
  @if ($slots.actions) {
    <div class="actions"><slot name="actions" /></div>
  }
  <button type="button" (click)="open = false">Dismiss</button>
</section>
```

<slots-filled-demo />

The content is fixed for a render, so `$slots` is too. In an island, an `@if` that reads only `$slots` is chosen on the server and never re-rendered: it may hold a `<slot />`, and the browser wires only the branch that was rendered. An `@if` that also reads state is an ordinary block, where a `<slot />` is still an error.

`clarusjs check` types `$slots` from the component's slots, so `$slots.footer` on a component without a footer slot is an error. A script that declares its own `$slots` keeps it.

