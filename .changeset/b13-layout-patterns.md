---
'clarusjs': patch
---

The plugin's `layouts` option checks its `include` and `exclude` route patterns as `routes` does (a JavaScript config isn't type-checked), and warns when one matches no page (#847).
