---
'clarusjs': patch
---

Stores are request-scoped on the server. A `get()` or `set()` on a module-level `state()` while the server answers a request now reads and writes that request's own value, so values set for one visitor are never rendered for another, including when renders interleave. The value a store starts from (its initial value, or one set as its module loads or outside any request) is read-only during a request: change it with `set()`, not in place. A module-level `derived()` is computed when the server reads it. Browser bundles are unchanged (0 B).
