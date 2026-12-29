---
"clarusjs": patch
---

A layout's root takes no attributes from the page it wraps: route params and `load()` data named like attributes (`id`, `hidden`, `role`, `data-*`) no longer land on the outermost layout's root element, as the components guide says (#1893).
