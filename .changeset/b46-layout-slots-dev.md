---
'clarusjs': patch
---

In `vite dev`, editing a layout so its named slots change now recompiles the pages under it, so a page's fill moves to the layout that now has its slot without editing the page (#1735).
