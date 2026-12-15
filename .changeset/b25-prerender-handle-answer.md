---
'clarusjs': patch
---

A build whose `handle()` (src/server.ts) answers a prerendered page with its own Response now names it: `prerender /x: handle() in src/server.ts answered 302 → /login`, with the same advice as for a `load()` (make the route `'server'`, or move the check to the client).
