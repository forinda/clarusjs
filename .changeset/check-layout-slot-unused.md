---
'clarusjs': patch
---

`clarusjs check` no longer reports `TS6196 '__cl_I___cl_layout_S' is declared but never used` on a page that has a layout but fills none of its slots, when the project's tsconfig sets `noUnusedLocals` (#1858).
