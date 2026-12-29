---
"@clarusjs/theme-docs": patch
---

The TechArticle's image goes through the site's base, as its URL does; the home page, app pages and error pages get no TechArticle (they're websites to `og:type`); and a page without a description gets none in its TechArticle instead of `description: ""` (#1959).
