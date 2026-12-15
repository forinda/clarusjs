---
'clarusjs': patch
---

The build manifest (`clarusjs explain`) gives a path the layouts and guards of the route the server picks: a catch-all now comes after a route with more params (`/docs/[id]/[x]` before `/docs/[...slug]` for `/docs/a/b`), as it does on the server.
