---
'clarusjs': patch
---

`clarusjs check` reports `shared()` given a `derived()` or another value that isn't a store (a `state()`, or a signal from `from()`), which passed before and failed at runtime; the message says what to pass (#884).
