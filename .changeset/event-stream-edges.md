---
"clarusjs": patch
---

`eventStream()`'s `send()` leaves out a `retry` that isn't a finite number (`NaN`, `Infinity`), and sends `data: undefined` as an empty data line, not the word `undefined` (#1926).
