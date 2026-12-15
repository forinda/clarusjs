---
"clarusjs": patch
---

`onNavigateError()` no longer reports a cancelled navigation (an `AbortError`: a newer navigation replaced it, or `stop()` was called) (#1493).
