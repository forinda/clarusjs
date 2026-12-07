---
'@clarusjs/ui-primitives': patch
'@clarusjs/editor': patch
'@clarusjs/theme-docs': patch
---

Their components call the script form's factories by their new names (#944): `defProps()`, `defModel()`, `defEvents()` and `defContext()`, which need clarusjs 0.25.
