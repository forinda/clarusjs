---
"clarusjs": patch
---

`eventStream()` refuses a `keepAlive` that isn't an interval (0, negative, `NaN`, `Infinity`), which sent a ping every millisecond (#2007).
