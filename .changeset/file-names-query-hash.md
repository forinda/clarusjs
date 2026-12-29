---
"clarusjs": patch
---

A component or page file whose name holds `?` or `#` (which Vite reads as a query and a hash) is refused by name, instead of failing the build with an unrelated error (#2018).
