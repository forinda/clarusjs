---
"clarusjs": patch
---

`fail(status, …)` takes an error status, 400 to 599, as `error()` does: another (`fail(200, …)`) throws a `RangeError` naming it, instead of a failed post answering as a success (#1975).
