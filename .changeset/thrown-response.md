---
"clarusjs": patch
---

A `Response` thrown from a page's `load()`, a guard or an endpoint (`throw redirect('/login')`, `throw error(404)`) is the answer, as a returned one is, instead of a 500 logged as `[object Response]` (#1939).
