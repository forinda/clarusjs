---
'clarusjs': patch
---

`clarusjs check` in a project without `typescript` installed says to install it (and still reports template and lint errors), instead of crashing with a `MODULE_NOT_FOUND` stack.
