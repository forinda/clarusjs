---
'clarusjs': patch
'@clarusjs/language-server': patch
---

`clarusjs check` follows `export * from` in a `.load.ts`, through relative modules: a page's `load()` brought in that way is typed against its inputs, and a layout's or component's one that can return a `Response` is reported at the `export *` line. It used to skip them (#2155).
