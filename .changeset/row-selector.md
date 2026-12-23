---
"clarusjs": minor
---

A `@for` row's `row.id === selected` (or `!==`, either way round), with `selected` state from outside the row, now re-runs only the rows whose answer changed: the compiler writes it as a read of one flag per key (`is()` in the runtime, as Solid's `createSelector`). Selecting a row among 10,000 went from 12.7 ms to 0.1 ms in Chromium. About 104 B gzip, only on pages that use it.
