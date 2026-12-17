---
'clarusjs': patch
---

`clarusjs migrate`: renaming an `@for` name that starts with `__cl_` keeps property reads, quoted keys and object keys that share the name, inserts a new name with `$` in it literally, and gives `item` when the rest of the name isn't a valid loop name (`__cl_1`, `__cl_$index`).
