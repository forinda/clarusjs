---
'clarusjs': patch
---

Stores are request-scoped on the server. A `get()` or `set()` on a module-level `state()` while the server answers a request now reads and writes that request's own value, so values set for one visitor are never rendered for another, including when renders interleave. Each request reads its own copy of the value a store starts from (its initial value, or one set as its module loads or outside any request), so changing it in place stays in that request; a store holding something that can't be copied exactly, such as a class instance, is frozen instead. A module-level `derived()` is computed when the server reads it. Browser bundles are unchanged (0 B).
