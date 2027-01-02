---
"@clarusjs/editor": patch
---

`@clarusjs/editor`, `/toolbar`, `/bubble` and `/suggestion` import in plain Node (a server, Vitest without the clarusjs plugin): their build carries the two ui-primitives behaviours they use (`position()`, `rovingFocus()`), which ship as TypeScript source Node won't strip under `node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`). `@clarusjs/ui-primitives` is no longer an install dependency (#2248).
