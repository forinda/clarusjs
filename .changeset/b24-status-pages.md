---
'clarusjs': minor
---

New: `error(status)` from `clarusjs/server`, for a guard, `handle()` or a server page's `load()` to return (`return error(403)`). A page asked for gets the site's page for that status, `src/pages/<status>.tscl`, rendered for the visitor (their cookies and `locals`, the site's layouts) at that status; without one, or for data, fragments and endpoints, plain text such as `Forbidden`. On a prerendered route the build fails naming the load file (#772, #848).

New: a page's `load()` sets the status its own HTML is served with, `status(404)` on its context (`LoadContext.status`): 200 or 400 to 599, on `'server'` routes only (a static or client route fails the build, naming the route), and in the page's own `load()` only, not a layout's or component's loader (#1531). `GuardContext` and `RequestHandler`'s context are `LoadContext` without `status`.

New: `type Guard`, the type of a `+guard.ts` `guard` export (#848).
