---
'clarusjs': minor
---

New plugin option `api.bodyLimit` (bytes): the site's body limit for the dev server, `vite preview` and `clarusjs serve`, and the default for a `defineHandler()` without its own `bodyLimit`. `BODY_LIMIT` still wins at run time (#1619).
