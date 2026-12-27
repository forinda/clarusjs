---
'@clarusjs/theme-docs': minor
---

`clarusjs-docs-eject <part>` copies a part of the layout into the site (`src/theme/<file>.tscl`) with its imports pointed at the package, so the copy builds as it is. Its first line records the theme's version and the part as it was; when an upgrade changes the theme's part, `vite build` and the dev server warn, until `clarusjs-docs-eject --stamp <file>` marks the copy current (#915).
