---
"clarusjs": patch
---

Views belong to their built server: two built servers loaded in one process each render their own views in their requests (the last one loaded won), and outside a request `render()` says it can't tell whose (#2224). `h()` outside a request gives root-relative URLs the build's base, as templates do (it gave `/`) (#2233). `renderText()` makes a relative link absolute against `site.url`, decodes Latin-1's named entities and common symbols (`&eacute;` stayed literal), indents nested lists, puts a `<summary>` and each `<option>` on their own line, and keeps an image's alt apart from the text beside it (#2237).
