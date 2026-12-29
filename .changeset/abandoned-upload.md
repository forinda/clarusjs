---
"clarusjs": patch
---

An upload the client abandons halfway (its body read failing because the client left) is no longer reported to `handleError()` or answered as a 500 (#2000).
