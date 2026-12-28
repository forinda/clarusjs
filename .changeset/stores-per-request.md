---
"clarusjs": patch
---

A store is kept per request however its module is first loaded: imported by `src/server.ts` before the request handler is set up, or first evaluated while a request is answered. A `derived()` over such a store is computed from the request's values (#1891).
