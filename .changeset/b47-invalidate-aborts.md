---
'clarusjs': patch
---

`invalidate()` in `clarusjs/fetch` now aborts a request already in flight for the key, so the value after it always comes from a request started after it.
