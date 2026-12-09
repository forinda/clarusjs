---
'clarusjs': patch
---

`TRACE`, `CONNECT` and `TRACK` requests to a server route answer 501 on `clarusjs serve`, the dev server and `vite preview`, instead of a 500 with a stack trace logged per request (fetch can't build a `Request` with those methods).
