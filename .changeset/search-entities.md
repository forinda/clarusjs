---
'@clarusjs/theme-docs': patch
---

Named character references in a page (`&mdash;`, `&rarr;`, `&hellip;`, `&eacute;`, HTML 4's set) are decoded in the search index and llms-full.txt, rather than shown as written and indexed as words (#2032). A numeric one past U+10FFFF, a surrogate or NUL is U+FFFD, as a browser reads it, rather than failing the build.
