---
'clarusjs': patch
---

`clarusjs check` takes an `@for` list that may be `null` or `undefined`, which renders `@empty` as an empty list does: no more "possibly undefined" for an optional prop (#842).
