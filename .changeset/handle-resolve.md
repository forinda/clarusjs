---
'clarusjs': minor
---

New: `handle()` in `src/server.ts` gets `resolve()`, which gives the answer the request would get (the page, endpoint, redirect or error page), once. Return it with headers added, such as a per-request `Content-Security-Policy`, to change the answer. A `handle()` that doesn't call it works as before.
