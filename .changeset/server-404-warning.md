---
'clarusjs': patch
---

`vite build` no longer warns "no 404 page" when `404.tscl` is rendered on the server: the server, `createMiddleware()` and an adapter's function answer unknown addresses with it (#2098). A `404.tscl` that is a client route gets a warning of its own, saying why it doesn't count, instead of being told to add the file it has.
