---
"clarusjs": patch
---

A file's server and client compiles share one parse and lowering (#887): Vite compiles a component once per environment in one process, and lowering doesn't depend on the target, so the second compile only emits. Output is unchanged.
