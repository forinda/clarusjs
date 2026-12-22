---
'clarusjs': patch
---

`clarusjs serve` (and `createListener()` / `createMiddleware()`) now gives each file a weak ETag from its content, so replicas built separately behind a load balancer agree on it; a file is hashed once until its size or modification time changes. `If-None-Match` now accepts a comma-separated list of tags, compared weakly, and `*`.
