---
"clarusjs": patch
---

A route that names one param twice (`src/pages/[id]/[id].tscl`) is reported by `clarusjs check` and the build, naming the file: the router would keep only the last value (#2026).
