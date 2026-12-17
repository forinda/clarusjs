---
'clarusjs': minor
---

Typed cache keys (#1104): declare `interface Keys` in `clarusjs/fetch` by merging (`{ posts: [page: number] }`), and `key`, `invalidate()`, `setData()`, `prefetch()` and action `invalidates` are checked against them. New types `Keys`, `CacheKey` and `KeyPrefix`. Without a declaration, keys stay `unknown[]`. Types only.
