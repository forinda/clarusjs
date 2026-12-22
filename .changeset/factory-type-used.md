---
'clarusjs': patch
---

`clarusjs check` (and the editor) no longer reports a type declared in the script and passed to `defProps<T>()`, `defEvents<T>()` or another factory as declared but never used (#1715).
