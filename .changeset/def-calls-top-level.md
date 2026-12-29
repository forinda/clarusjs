---
"clarusjs": patch
---

A `defProps()`, `defModel()`, `defEvents()`, `defContext()` or `defAttrs()` call that isn't a top-level declaration (inside a function or a block, or a bare statement) is a located compile error, instead of a call to a global that fails at render (#1914).
