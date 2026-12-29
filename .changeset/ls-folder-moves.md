---
"@clarusjs/language-server": patch
---

Moving a folder of components, or a Markdown page, rewrites the `@import`s that reach it (and a moved page's own relative imports), as moving one `.tscl` file already did: the server now asks to hear of folder moves, and expands each into the files it holds (#2062).
