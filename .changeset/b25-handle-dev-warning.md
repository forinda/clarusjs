---
'clarusjs': patch
---

In development, `handle()` (src/server.ts) answering, or setting `locals`, for a static or client route now warns once per route: production builds such a route once and runs `handle()` for it only at build time, without a visitor. The warning names the route and the fix (make it `'server'`, or move the logic to an endpoint).
