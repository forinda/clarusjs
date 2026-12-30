---
'clarusjs': patch
---

A project that maps `~` itself, in its tsconfig `paths` (`"~/*": ["./src/client/*"]`) or in Vite's `resolve.alias`, gets its own mapping in `@import` (stylesheets and modules), island scripts, `.load.ts` files and `clarusjs check`, instead of the built-in `~/` → `src/` (#2096). Without a mapping of its own, `~/` is `src/` as before. `.clarusjs/views.d.ts` writes an aliased import as the path it reaches, so an app's own tsconfig needn't know a Vite-only alias.
