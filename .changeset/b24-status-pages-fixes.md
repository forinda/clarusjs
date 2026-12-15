---
'clarusjs': patch
---

A status page's `load()` no longer runs twice when `handle()` returns `resolve()`'s `error()` answer.

A status page whose `load()` calls `status()` with its own status (`status(403)` in `403.load.ts`) is served, not replaced by plain text.
