---
"clarusjs": patch
---

`from(store, { set })` returns its signal itself, with its `set()` replaced, not a copy: `persist(from(…, { set }), key, { storage: 'cookie' })` on the server now renders the request's cookie value, not the initial one (#1903).
