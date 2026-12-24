---
'@clarusjs/theme-docs': patch
---

Versioned docs: an archived version's menu no longer calls its own version "latest". `clarusjs-docs-versions fetch` takes the label off that entry and adds a "latest" entry before it, linked to the same page in the latest docs; archives already published are mended too.
