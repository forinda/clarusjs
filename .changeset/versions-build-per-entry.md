---
'@clarusjs/theme-docs': patch
---

`clarusjs-docs-versions snapshot` replaces every `{base}` in the build command, not only the first, and an entry in `versions.json` can have its own `build` and `out` (new), for releases built by another tool; the others use the file's (#1499).
