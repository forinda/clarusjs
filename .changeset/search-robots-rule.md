---
'@clarusjs/theme-docs': patch
---

Search and the sidebar read a page's robots tag as the sitemap does (#2034): `content="none"` keeps a page out of both, as `noindex` does, with the tag's attributes in any order and quoted or not; a robots tag inside an HTML or template comment doesn't drop the page.
