---
'clarusjs': patch
---

`clarusjs check` no longer reports TS6059 ("not under rootDir") for every file when the project's `tsconfig.json` sets `outDir`, `declarationDir` or `rootDir` (#2077): the check's own config in `.clarusjs/` emits nothing, so it now clears those (and `composite`) instead of inheriting them.
