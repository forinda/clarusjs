---
'clarusjs': minor
---

A page's `load()` now runs alongside its component and layout loaders instead of before them, so a page whose `load()` and a component loader each take 100 ms answers in about 100 ms, not 200. A `Response` the page's `load()` returns (such as `redirect()`), or its failure, is still the answer: the other loaders' results and failures are then dropped. Because they start together, a component or layout loader no longer sees `locals` that the page's `load()` writes; set shared values in `handle()` or a guard, which run first. Their cookies are sent only once the page's `load()` returns data. A page's `load()` is therefore no access check for those loaders: check access in a `+guard.ts` or `handle()`, which run before any loader; in development, a `load()` that answers on a route with loaders warns once.
