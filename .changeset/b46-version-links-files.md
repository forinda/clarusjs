---
'@clarusjs/theme-docs': patch
---

`clarusjs-docs-versions fetch` keeps a live page's link to a file an archived version has (`/v0.30/guide/lists/index.html`, an asset, a `.txt`) instead of sending it to that version's home; only links to pages the version lacks go there.
