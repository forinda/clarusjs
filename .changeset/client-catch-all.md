---
'clarusjs': minor
---

New: a catch-all route can be a client route (#1530). The client router matches a last `[...name]` segment (the rest of the path, decoded and joined with `/`) and `[[...name]]` (that, or `''` for its folder), after the routes without one, as the server does; `params.name` is a string. The startup error for a `'client'` catch-all is gone.
