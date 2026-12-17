---
'clarusjs': patch
---

The endpoint manifest (devtools, `api.openapi`) describes a zod `Date` as an ISO date-time string and a `bigint` as a string of digits, the way JSON and a query carry them, defaults included. Before, one such field made its whole part's JSON Schema fail. A plain `z.date()` or `z.bigint()`, which can't arrive as JSON, is noted with the `z.coerce` schema that can.
