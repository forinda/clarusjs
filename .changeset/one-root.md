---
'clarusjs': minor
---

**Breaking:** a component has one root element (#810). What a parent passes (`class`, attributes, events) lands on it, and in `<style scoped>`, `:scope` is that one element. The root is one element (a component there counts), or an `@if` chain whose branches each hold one element. Whitespace, comments, `<script>`, `<style>`, `<cl-head>` and what renders no box (head tags, `<input type="hidden">`, an element written with `hidden`) don't count; pages, layouts and whole `<html>` documents are exempt.

Several top-level elements, a root `<fragment>`, `@for` or `@await` at the top, a lone `<slot />` or text are a compile warning in this version, with its place, and an error from the next minor version. `clarusjs check` reports the same (the `one-root` rule), and its fix, like `clarusjs migrate`, wraps the roots in a `<div>` (a root `<fragment>` becomes one): pick the element that fits, since a `<div>` can change the layout.

What a parent passes lands on that root, past what renders no box, and on the branch shown of an `@if` chain without `@else` too (it used to need an `@else`). `<fragment>` stays for grouping inside a component (an `@if` branch, a `@for` row, slot content).

The compile warning about a plain `<style>` (global since 0.9) is removed.
