---
"clarusjs": patch
---

A cancelled or timed-out optimistic call (`abort()`, its island leaving the page) fetches its key again instead of restoring the last confirmed value: the request may have reached the server (#1921).
