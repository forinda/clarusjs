---
'clarusjs': minor
---

New public API: `defineHandler(schemas, handler)` from `clarusjs/server` checks and parses an endpoint's params, query and body with Standard Schemas (Zod, Valibot, ArkType…) before its handler runs, and types the handler from them. A request that fails answers 400 `application/problem+json` naming the part and its issues; a body over `bodyLimit` (1 MB by default) answers 413. Query and params schemas must accept strings; with a `response` schema, the handler's data must match it.
