---
"clarusjs": patch
---

`setSearch()` rewrites only the query pairs it changes: the others keep their encoding (`%20`, `a,b`), empty values and order, instead of all being re-serialised (#1972).
