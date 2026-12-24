---
"clarusjs": minor
---

**Breaking:** two forms deprecated since 0.25 are now compile errors, with their place and what to write instead:

- the factories' old names, `props()`, `model()`, `events()` and `context()`: write `defProps()`, `defModel()`, `defEvents()` and `defContext()`;
- an `@for` item or `let` alias starting with `__cl_` in an island (the compiler's prefix).

`clarusjs migrate --write` rewrites both. Several root elements in a component are an error too (one-root-error changeset).
