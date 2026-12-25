---
'@clarusjs/theme-docs': patch
---

A docs page or lesson tells social cards it is an article (`og:type` `article`), as its TechArticle JSON-LD already says. The home page (at `/` or the site's base), tool pages (`app`) and the 404 and 500 pages say `website`, so a client route swapping back to them restores it.
