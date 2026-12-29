---
"clarusjs": patch
---

`handleError()` hears every request that fails: two requests failing with the same error object (a rejected shared promise) are each reported, not only the first (#1999).
