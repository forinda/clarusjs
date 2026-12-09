---
'clarusjs': patch
---

A function's own `state`, `derived` or `shared` (a parameter or a local of that name) is called as written in the server's render, as it is in the browser: the server compiled every call of those names as the runtime's, so `state(v)` there rendered `v`, whatever the function did.
