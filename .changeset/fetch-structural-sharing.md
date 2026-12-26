---
'clarusjs': minor
---

`clarusjs/fetch`: a new answer for a cache key keeps the parts equal to the cached one as the same objects (structural sharing, #838). A refetch or `setData()` that changes one row of a list keeps the other rows' objects, so the `@for` rows and holes that read them don't update, and an answer equal to the cached one keeps it whole. Plain objects and arrays are compared; anything else is taken as given.
