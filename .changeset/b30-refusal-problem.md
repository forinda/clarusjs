---
'clarusjs': patch
---

A request the dev server, `vite preview` or `clarusjs serve` refuses before it reaches the app (a body declared over the limit: 413; TRACE: 501) is answered with problem details (`application/problem+json`), as `defineHandler()`'s refusals are.
