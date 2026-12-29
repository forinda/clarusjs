---
"clarusjs": patch
---

An error a `derived()` throws reaches the effect that reads it, where it reads it, instead of coming out of the write that set off the update (an event handler); a read before it recomputes throws the same error, and the effect runs again once it recovers (#1896).
