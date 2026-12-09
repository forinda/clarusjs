---
'clarusjs': minor
---

New: `handleError()` in `src/server.ts`, a hook that hears every unexpected server error (a `load()`, render, guard, endpoint or `handle()` that throws) with the request and its `locals`, to report it to an error tracker. It can't change the answer: the visitor still gets the 500 page, with nothing of the error in it. It is awaited, and an error it throws is logged without changing the answer. Its type is `HandleError` from `clarusjs/server`.
