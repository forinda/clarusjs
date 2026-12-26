---
'clarusjs': minor
---

`cookies.set()` takes `partitioned` (CHIPS, always Secure) and `priority`. `cookies.delete()` takes the same attributes as `set()` except `maxAge` and `expires`, so a partitioned cookie can be removed. After a `set()` in the same request of a cookie with the same name, `path` and `domain`, it reuses the attributes that `set()` gave it; options passed to `delete()` win.
