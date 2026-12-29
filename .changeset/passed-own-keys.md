---
"clarusjs": patch
---

A component's passed attributes, and the slots it checks, are read from the object's own keys only, and a passed attribute is never an event handler (`on…`), as in a spread (#1888).
