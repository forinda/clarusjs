---
'@clarusjs/theme-docs': patch
---

A docs page or lesson tells social cards it is an article (`og:type` `article`), as its TechArticle JSON-LD already says. The home page (at `/` or the site's base) and tool pages (`app`) say `website`, so a client route swapping back to them restores it.
