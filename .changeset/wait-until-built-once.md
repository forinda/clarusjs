---
"clarusjs": patch
---

`waitUntil()` in the `load()` of a route built once (`'static'` or `'client'`) is refused, as `status()` and `cache()` are, and fails the build: the work ran once, at build time, never per visit, and a failure was only logged (#2231).
