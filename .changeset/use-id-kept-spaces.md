---
'clarusjs': patch
---

`useId()` ids stay unique across fragment swaps (#1570): ids made inside a `data-cl-persist` element (or a component written with `data-cl-persist`) come from that element's own space, made from its key, and ids made inside the `data-cl-swap` region from the page's region space (`cl-<page>-r0`…). A kept element's ids no longer reach a new element when you come back to a page whose render has changed.
