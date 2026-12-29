---
"clarusjs": patch
---

A Response returned from a page's `load()` or from `handle()` whose streamed body fails after its headers were sent is reported to `handleError()` and logged, as an endpoint's is (#1941).
