---
title: "Lazy attach"
group: "Interactivity"
order: 5
description: "Load an island's code when the browser is idle, when it is visible or on first use."
---

# Lazy attach

<p class="td-lead">By default an island's code loads as soon as the page does. Add <code>attach</code> to load it later.</p>

<div class="table-wrap" tabindex="0">
<table>
    <thead><tr><th>Value</th><th>Loads</th></tr></thead>
    <tbody>
      <tr><td><code>attach="load"</code></td><td>as soon as the page loads (the default)</td></tr>
      <tr><td><code>attach="idle"</code></td><td>once the browser has nothing else to do, or 2 seconds after the page loads if it stays busy {since=0.43.1}</td></tr>
      <tr><td><code>attach="visible"</code></td><td>when it scrolls into view</td></tr>
      <tr><td><code>attach="interaction"</code></td><td>the first time someone clicks, types or focuses inside it</td></tr>
    </tbody>
  </table>
</div>

```tscl
<comments attach="visible" [post]="post.id" />
```

In a build, a page's `<head>` lists the code of its islands that load at once, with everything that code imports, as `<link rel="modulepreload">` {since=0.43.0}: the browser downloads it all together while it reads the page, rather than one level after another. Islands with another `attach` aren't listed, since they may never load.

This counter is `attach="visible"`: its code loads as it scrolls into view (open the network panel to watch).

<div class="demo" id="visible-demo"><counter attach="visible" /></div>

Nothing the visitor does is lost while the code loads: clicks, key presses, input and form submissions inside the island are held and replayed once it attaches (a replayed event is a copy of the original: a key press keeps its key and modifier keys such as Ctrl; a held submit is submitted again instead, with the button that submitted it, so its `name` and `value` are sent). Key presses are replayed as `keydown` only: a `(keyup)` or `(keypress)` handler misses those. A form doesn't post in the meantime. Only clicks the island handles are held: on an element with an event handler or a `[use]`, or inside a form. A plain link in the island goes at once, as without JavaScript. The copy buttons on this site use `attach="interaction"`.

## A child component when it's needed {since=0.41.0}

`attach` delays a whole island. Inside an island, a child component that only some branches show can wait too: import it with `?lazy`, and its code stays out of the island's own chunk until a branch needs it.

```tscl
<script lang="ts">
  import LazyChart from './lazy-chart.tscl?lazy'
  let tab = state<'table' | 'chart'>('table')
  const points = [3, 8, 5, 12, 7]
</script>
<div>
  <button type="button" (click)="tab = 'chart'">Chart</button>
  @if (tab === 'chart') { <lazy-chart [points]="points" /> } @else { <p>{{ points.join(', ') }}</p> }
  @placeholder { <p role="status">Loading the chart…</p> }
</div>
```

<div class="demo" id="lazy-child-demo"><lazy-demo /></div>

- **On the server**, nothing changes: the child renders into the page's HTML as any other, so the branch the page opens with is there without its code.
- **In the browser**, the first time a branch with the child is picked, its module is imported. Until it arrives, the branch shown before stays, or the `@if`'s `@placeholder { … }` shows if it has one. Then the branch renders.
- **`?lazy&prefetch=idle`** starts the import once the browser is idle, so a likely next branch is ready when it's picked.
- **A failed import** is logged, and the branch shown stays; the next switch tries again.
- **Where it goes:** an `@if` branch, or outside blocks. A `@for` row or an `@await` branch renders at once in the browser, so a `?lazy` child there is an error: import it without `?lazy`. `@placeholder` follows an `@if` with a lazy child in a branch.

