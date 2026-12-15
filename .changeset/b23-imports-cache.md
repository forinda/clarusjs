---
'@clarusjs/language-server': patch
---

The components a template can use by name are worked out once, not on every request for every file: `.clarusjs/components.json` is read and the name index built again only when a `.tscl` file is added or removed, or when `components.json`, a `tsconfig.json` or a `jsconfig.json` changes. Find All References on a component used by name no longer reads `components.json` once per file (#1453).
