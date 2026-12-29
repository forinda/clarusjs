---
"clarusjs": patch
---

A guarded client route whose `load()` returns data the browser can't take (a function, a class instance) answers its `__data.json` with a 500, reported to `handleError()` with no detail sent, instead of `fetch()` rejecting with no response (#1936).
