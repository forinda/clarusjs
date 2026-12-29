---
"clarusjs": patch
---

A page `entries()` lists twice is built, and listed in the sitemap, once; and the build warns when two pages would be one file on macOS or Windows (names that differ only in case, or in how an accented letter is encoded), where one would replace the other (#2015).
