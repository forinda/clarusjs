---
'clarusjs': patch
---

`vite build` warns when two `headers` patterns that can match the same path both set `Cache-Control`. That includes a site-wide rule overlapping the built-in immutable rule for hashed assets. Hosts join such values into a contradiction (`immutable, no-cache`). Each warning names the two patterns, a path they share and the joined value it gets. Patterns that only partly overlap, like `/:lang/docs/*` and `/en/*`, aren't caught yet. The deploy guide explains the join (#869).
