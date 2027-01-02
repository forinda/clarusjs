---
"clarusjs": patch
---

`cleanup()` from `clarusjs/testing` empties `clarusjs/fetch`'s keyed cache, so the next test's resources fetch with that test's stubs instead of showing an answer an earlier test cached (#2198).
