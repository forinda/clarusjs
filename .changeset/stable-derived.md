---
'clarusjs': minor
---

`stable(fn, equals)` (experimental) wraps a `derived()`'s function so it keeps its last value while the new one is equal by `equals`: a derived that returns a fresh array or object with the same contents no longer runs every reader again (#1109). A wrapper rather than an option of `derived()`, so the runtime every island shares stays the same size; on the server it keeps nothing.
