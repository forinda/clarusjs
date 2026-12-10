---
'clarusjs': patch
---

A prerendered page whose `load()` answers with a Response (such as `redirect()`) now fails the build naming the load file, the status and where it redirects, and how to fix it (make the route `'server'`, or move the check to the client), instead of a bare `status 303`.
