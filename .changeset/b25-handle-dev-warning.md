---
'clarusjs': patch
---

In development, `handle()` (src/server.ts) answering for a static or client route, or setting `locals` for one with a `load()` (its own or a component's), now warns once per route: production builds such a route once and runs `handle()` for it only at build time, without a visitor. The warning names the route and the fix (make it `'server'`, or move the logic to an endpoint).
