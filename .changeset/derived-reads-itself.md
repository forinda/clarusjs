---
"clarusjs": patch
---

A `derived()` that reads itself throws "a derived() reads itself", instead of returning its last value and overflowing the stack on the next write (#1895).
