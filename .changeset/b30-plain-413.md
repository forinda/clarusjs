---
'clarusjs': patch
---

A plain endpoint that reads a body past the server's body limit (one sent without `Content-Length`) answers 413 with problem details, as `defineHandler()` does, instead of 500, and it isn't reported as a server error (#1608).
