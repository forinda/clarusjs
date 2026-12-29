---
"clarusjs": patch
---

A prop default that reads a script `let`, `const` or `class` (not set yet when the props are read) is a located compile error, instead of a `ReferenceError` at render; an earlier prop of the pattern, an import and a function declaration stay fine (#1913).
