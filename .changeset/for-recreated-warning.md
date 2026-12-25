---
'clarusjs': patch
---

In development, a `@for` keyed by objects (`track item`, or by an object) warns once when an update recreates every row because none of the new items is one it had: what a refetch of the same records does. The warning suggests tracking by an id. Production builds drop it (#842).
