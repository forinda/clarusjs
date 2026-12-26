---
'clarusjs': minor
---

An endpoint can export `fallback`, which answers every method the file doesn't export instead of 405 (`HEAD` still goes to `GET` first). Any method through it but GET, HEAD and OPTIONS is a write, checked for cross-site requests; its own `bodyLimit` is the one the host is told. `api()` types the other methods as `fallback`'s handler, and OpenAPI notes the fallback on the path.
