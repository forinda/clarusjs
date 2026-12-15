---
'clarusjs': minor
---

**Behaviour change:** an error page with its own `load()` (`404.load.ts`, `500.load.ts`, or one for an `error()` status such as `403.load.ts`) now runs its folders' `+guard.ts` files before it renders, as the page it answers for would, since its `load()` may count on them (#1297). If a guard answers (a redirect, or `error(403)` while rendering the 403 page), the visitor gets the plain-text error instead of the page. Error pages without a `load()` still render without guards. A HEAD request for a failing page without a 500 page now gets no body.
