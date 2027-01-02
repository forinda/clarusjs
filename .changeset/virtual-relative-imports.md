---
"clarusjs": patch
---

The modules `clarusjs check` writes in `.clarusjs/virtual` import the components a page uses by tag, and its folder and config layouts, by a path relative to themselves, so plain `tsc` with the tsconfig Getting started shows resolves them (TS2307 before, as they were root paths only check's own tsconfig mapped) (#2188).
