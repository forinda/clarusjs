---
'clarusjs': minor
---

**Breaking:** a component has one root element (#810). What a parent passes (`class`, attributes, events) lands on it (exceptions below), and in `<style scoped>`, `:scope` is that one element. The root is one element (a component there counts), or an `@if` chain whose branches each hold one element. Whitespace, comments, `<script>`, `<style>`, `<cl-head>` and what renders no box (head tags, `<input type="hidden">`, an element written with `hidden`) don't count; files under a `pages/` or `layouts/` folder and whole `<html>` documents are exempt (a layout configured from another folder is checked like a component).

Several top-level elements, a root `<fragment>`, `@for` or `@await` at the top, a lone `<slot />` or text are a compile warning in this version, with its place, and an error from the next minor version. `clarusjs check` reports the same (the `one-root` rule), and its fix, like `clarusjs migrate`, wraps the roots in a `<div>` (a root `<fragment>` becomes one): pick the element that fits, since a `<div>` can change the layout. A lone `@if` with several elements in a branch, or a `<fragment>` as a branch's root, has no fix (`clarusjs migrate` leaves it as it is): wrap that branch's elements in one element by hand.

What a parent passes lands on that root, past what renders no box (unless that is all the component renders), and on the branch shown of an `@if` chain without `@else` too (it used to need an `@else`). Not in an island whose root is an `@if` chain: its branches re-render in the browser, without what was passed, so give such a component one element around the `@if`. Nor onto a root that loads something (`<iframe>`, `<embed>`, `<object>`: what is passed could set what it loads), or a root with its own `[...]` spread. `<fragment>` stays for grouping inside a component (inside an `@if` branch's element, a `@for` row, slot content), but not as a branch's root.

The compile warning about a plain `<style>` (global since 0.9) is removed.
