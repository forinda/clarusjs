---
"clarusjs": patch
---

`clarusjs check` reports a default that doesn't match its type, at the default: `const { a = 1 } = defProps<{ a?: string }>()`, a `defProps()` callback's default, `@input a: string = 1`, and a `defModel()` or `@model` default. Before, the local widened (`string | 1`) without a word. This is a stricter check: a project that passed may now report these (#1917).
