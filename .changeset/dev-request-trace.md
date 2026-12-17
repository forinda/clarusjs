---
'clarusjs': minor
---

The dev request trace (#1655). Under `vite dev`, every response says who answered it and how long each step took: `x-clarusjs-answered-by: guard src/pages/admin/+guard.ts` and a `Server-Timing` header with `handle()`, each guard, `load()`, the endpoint and the render. A 302 from a guard is no longer indistinguishable from one sent by a `load()` or `handle()`. `api.devtools` keeps the last 200 traces (`traces()`), sends each one to a devtools plugin as `clarusjs:trace`, and gains `endpoints()`. Builds carry none of it.
