---
title: "Lists"
group: "Templates"
order: 6
description: "Repeat content with @for: track keys, @empty, and each row's $index, $count, $first, $last, $even and $odd."
---


# Lists

<p class="td-lead">Repeat content with <code>@for</code>.</p>

```tscl
<ul>
  @for (post of posts; track post.id) {
    <li>{{ $index + 1 }}. {{ post.title }}</li>
  } @empty {
    <li>No posts yet.</li>
  }
</ul>
```

- `track` gives each row a key. Without it, rows are keyed by position, and in an interactive component the compiler warns: a row's state would move to another item when the list changes order. To match rows by position on purpose, write `track $index`.
- The key is an expression that reads the row: `track post.id`, or a function called with the row, `track keyOf(post)`. A key that reads neither the item nor `$index`, such as a function's name (`track keyOf`) or a function (`track (p) => p.id`), would give every row the same key, so it's a compile error.
- `@empty` shows when the list is empty, or `null` or `undefined` (an optional prop needs no `?? []`). It follows the `@for`'s closing `}`: `@else` belongs to `@if`. An `@else` or `@empty` right after a block that doesn't take it (an `@else` after a `@for`, an `@empty` after an `@if`) is a compile error, as it would show as text. Anywhere else, such as `<p>@else {b}</p>` or after a `{{ }}` hole, it is text.

## A row's names

Besides its item, each row has:

| Name | Value |
|---|---|
| `$index` | its position, from 0 |
| `$count` | how many rows there are |
| `$first`, `$last` | whether it's the first or the last row |
| `$even`, `$odd` | whether its index is even or odd |

```tscl
@for (row of rows; track row.id) {
  <li [class]="$even ? 'even' : 'odd'">{{ $index + 1 }} of {{ $count }}{{ $last ? ' (last)' : '' }}</li>
}
```

In an interactive component they follow the list: add a row, and the old last row isn't `$last` any more.

<row-names />

These names are taken: an item can't be called `$index`, `$count`, `$first`, `$last`, `$even` or `$odd`. A `@for` has one `track` and at most one `@empty`.

## Where a list can go in an interactive component

In an interactive component, the browser finds a list's rows by comment markers around them, so two places are refused at compile time:

- **Rows straight inside `<table>`.** The HTML parser moves `<tr>` rows into a `<tbody>` of its own, away from the markers. Write the `<tbody>`: `<table><tbody>@for (row of rows; track row.id) { <tr>…</tr> }</tbody></table>`. The same goes for an `@if` or `@await` that renders rows.
- **A row that is an interactive component.** An island sits in a `<cl-island>` wrapper, which the parser won't leave inside a table: a component with browser work whose top-level element is a `<tr>`, `<td>`, `<tbody>` or another table part is a compile error at that element {since=0.43.1}. Put the whole `<table>` in the interactive component, or keep the rows static and make an island of what's inside a cell (`<td><row-actions [id]="row.id" /></td>`).
- **Inside `<textarea>`, `<title>` or `<style>`.** Their content is raw text, where a marker is only text. Bind a textarea's value instead (`[value]`), and build a title's text in a component with neither a `<script>` nor an `@model`.

A component with neither a `<script>` nor an `@model` renders on the server only and has no markers, so both work there (an `@model` makes a component interactive, script or not).

Other nestings the HTML parser rewrites, in any component (a `<div>` row straight in `<tbody>`, which the browser moves before the table; a `<div>` inside `<p>`), are lint warnings: [`html-nesting`](/guide/lint#rules).

## Reordering rows

A list reorders by being set to a new order: a keyed `@for` moves the rows it already has, with their state and focus, and only the rows whose `$index` changed update their text. Here the rows are reranked by dragging (pointer or touch), by the keyboard (focus a row, Space picks it up, ↑ ↓ move it, Space drops it), or by typing a rank, and deleted:

<ranking-demo />

```tscl
<script lang="ts">
  import { dragDrop } from '@clarusjs/ui-primitives/drag-drop.js'
  let rows = state([{ id: 1, name: 'Write the docs' }, { id: 2, name: 'Fix the build' }])
  function move(id: number, to: number) {
    const from = rows.findIndex((r) => r.id === id)
    if (from < 0) return // deleted while it was held
    const next = rows.toSpliced(from, 1)
    next.splice(to, 0, rows[from]!)
    rows = next
  }
  const wire = (el: HTMLElement) => dragDrop(el, { onDrop: ({ item, index }) => move(Number(item.dataset.drag), index) })
</script>

<table [use]="wire">
  <tbody data-drop="tasks" aria-label="Tasks">
    @for (r of rows; track r.id) {
      <tr [data-drag]="r.id" tabindex="0">
        <td>{{ $index + 1 }}</td>
        <td>{{ r.name }}</td>
        <td><button type="button" (click)="rows = rows.filter((x) => x.id !== r.id)">Delete</button></td>
      </tr>
    }
  </tbody>
</table>
```

- **[`dragDrop()`](https://ui.clarusjs.com/components/drag-drop/)** from `@clarusjs/ui-primitives` moves nothing itself: it says where the item went (`onDrop`), and the list is set in that order. Each step is announced to screen readers. A field or button inside a row keeps its own keys.
- **Key by the item** (`track r.id`), never `track $index`: by position, a moved row would hand its state and focus to the row that took its place.
- **A long list:** a move near the top shifts every row's `$index`, so every rank cell updates. Measured in Chromium with the CPU slowed 4×, a rerank or delete answers in under 120 ms at 1,000 rows, except a delete that also moves focus (320 ms), because focusing makes the browser restyle every row at once. For thousands of rows, give the table `table-layout: fixed` and the rows `content-visibility: auto` (a 5,000-row rerank went from 1.2 s to 160 ms), or show a window of the list.

## Nested loops {since=0.17.0}

Inside a nested `@for`, `$index` and the other names are the inner loop's. To use the outer row's, name it in the outer loop's header with `let`:

```tscl
@for (section of sections; track section.id; let s = $index) {
  <h3>{{ s + 1 }}. {{ section.title }}</h3>
  @for (step of section.steps; track $index) {
    <p>{{ s + 1 }}.{{ $index + 1 }} {{ step }}</p>
  }
}
```

`let` takes any of the row's names, separated by commas: `let s = $index, last = $last`. The alias follows the row like the name it stands for. Here, adding a section at the top renumbers every step below it:

<nested-rows />

Indexing an outer loop's list with the inner `$index`, as in `sections[$index]` inside the steps loop, is a compile error that points to `let`: that `$index` counts steps, not sections, so it would read or write the wrong section. An inner row that reads neither its item nor `$index` and uses `$first`, `$last`, `$even`, `$odd` or `$count` gets a lint warning ([`for-outer-row`](/guide/lint#rules)): it most likely meant the outer row's. Binding a nested field two ways goes through the outer alias ([Forms](/guide/forms#large-forms)):

```tscl
<input [(value)]="order.sections[s].items[$index].name">
```

Key the outer loop by its item, as `track section.id` above, not by `$index` {since=0.43.0}. Kept by position, an outer row gets another section when the list changes order, and its inner loop finds none of its keys, so it rebuilds every step: reversing 100 groups of 100 rows added and removed 50,000 nodes when it was measured. In an interactive component, an outer `@for` tracked by `$index` whose rows hold a `@for` gets a compiler warning that says so. `let s = $index` still names the outer index, whatever the key.

Inside an interactive component, rows with the same key keep their elements when the list changes; new rows are rendered and removed rows are cleaned up. When rows only change places, few of them move: two rows trading places move two, and a row dragged somewhere else moves one, so a field's focus and a playing video in the others stay put. The to-do list on the [home page](/) is built this way.

### Trees: a component that renders itself

A reply thread or a folder tree is often a component that renders itself for each child. Rendering stops 256 components deep with an error naming the component, which also catches data that contains itself (a node that is its own child). When the tree comes from users, cap how deep you show it (a "continue this thread" link past a few levels), or flatten it into one list of `{ node, depth }` rows and indent by `depth`: a flat list renders and updates in time proportional to its length, however deep the tree.
