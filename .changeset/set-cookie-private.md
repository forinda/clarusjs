---
"clarusjs": patch
---

An answer that sets a cookie is never cached publicly: a `Cache-Control` with `public` or `s-maxage`, set by `handle()`, a `load()` or an endpoint, becomes `private` (its other directives stay), since a shared cache would hand the cookie to other visitors (#1947).
