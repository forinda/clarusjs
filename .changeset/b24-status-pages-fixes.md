---
'clarusjs': patch
---

A status page's `load()` no longer runs twice when `handle()` returns `resolve()`'s `error()` answer.

A status page whose `load()` calls `status()` with its own status (`status(403)` in `403.load.ts`) is served, not replaced by plain text.

The status page for an `error()` keeps the headers set on it, such as `WWW-Authenticate` on `error(401)`; the page's content type wins.

An endpoint's `error()` stays plain text when `handle()` returns it, as the docs say.

A HEAD request answered with a plain `error()` gets no body, an endpoint guard's included.
