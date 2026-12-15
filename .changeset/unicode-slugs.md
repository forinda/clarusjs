---
'@clarusjs/content': patch
---

`slugify()` keeps the letters, marks and digits of non-Latin scripts, so a heading such as `## 快速开始` or `## Настройка` gets its own anchor (`#快速开始`, `#настройка`) instead of `#section`, `#section-1`… Anchors and search results for such headings change; links to the old `#section-N` anchors need updating. Letters and marks Unicode files as Common or Inherited but that belong to other scripts (Japanese `ー`, Arabic vowel marks) are kept too. Latin headings slug exactly as before (accents dropped).
