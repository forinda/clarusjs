---
"clarusjs": patch
---

`compile()`'s `loader` and `hot` options are marked `@internal` in their doc comments: only the Vite plugin passes them, and they may change without notice. They stay in `CompileOptions`; code that passes them keeps working.
