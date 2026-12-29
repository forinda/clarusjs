---
"@clarusjs/deploy": patch
---

Netlify, with a server-rendered 404: each redirect's path in the function's `excludedPath` is a valid URLPattern matching that path, with characters such as `+` and `(` written as literals (#2055).
