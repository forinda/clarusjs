---
'clarusjs': patch
---

A status page's `load()` no longer runs twice when `handle()` returns `resolve()`'s `error()` answer.
