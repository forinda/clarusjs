---
'clarusjs': patch
---

`@for` and its blocks now refuse, with a located error, what they rendered wrong (#842). Each of these compiled before and was already broken:

- An `@else` or `@empty` that no block takes: an `@else` after a `@for` (or an `@empty` after an `@if`) was printed as page text. The error says which one the block takes.
- A `track` that doesn't read the row (its item or `$index`): `track byId` was never called and `track (x) => x.id` was a function, so every row got the same key and the list fell back to matching by position with duplicate-key warnings. Write `track byId(item)` or `track item.id`. A function's own `item` in the key (`track (() => { const item = … })()`) is not the row.
- In an island, an `@if`, `@for` or `@await` inside `<textarea>`, `<title>` or `<style>`: their content is raw text, where the block's markers are only text, so the block never updated. An SVG `<style>` (or `<title>`) isn't raw text, so blocks in it still work. Reactive `{{ }}` holes there were already an error.
- In an island, a block rendering `<tr>` rows straight inside `<table>`: the HTML parser moves the rows into a `<tbody>` of its own, away from the list's markers, and the list corrupted on its first reorder or removal. Wrap the rows in `<tbody>`.

A `<title>` inside `<svg>` is no longer taken for raw text: a reactive `{{ }}` in it, refused before, now compiles in an island (a `<title>` in content passed to a component stays raw text: the component may put it in a `<foreignObject>`).
