---
'@clarusjs/theme-docs': patch
---

Tables in `.table-wrap` (Markdown's, from `@clarusjs/content`) stay `display: table`, so `width: 100%` and a frame span the column; the wrapper scrolls them on a small screen. A table without one keeps scrolling itself (#1169).
