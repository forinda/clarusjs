---
'clarusjs': patch
---

`state<Row>(initial)` type-checks when `initial` is a (readonly) input (#779): the state is writable, and needs no `structuredClone` or cast, since writing it never reaches the input's object. `state(initial)` without a type stays readonly, as before.
