---
'clarusjs': patch
---

Every documented export carries a `@stability stable` or `@stability experimental` JSDoc tag (#1111), shown on hover. Typed endpoints (`defineHandler()`, `eventStream()`, `api()`, `upload()`, `events()`, `ndjson()`) and `setHash()` are experimental; the Stability guide lists them.
