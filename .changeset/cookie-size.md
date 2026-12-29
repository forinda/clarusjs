---
"clarusjs": patch
---

`cookies.set()` throws for a cookie whose name and value (encoded, with its signature when signed) pass 4096 bytes, which browsers drop silently (#1950).
