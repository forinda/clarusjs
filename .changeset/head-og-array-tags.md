---
'clarusjs': patch
---

Head merging keeps every value of an Open Graph array property (`article:tag`, `article:author`, `og:locale:alternate`, `book:tag`, `video:actor`…) instead of the last one; an exact duplicate (same property and content) still merges, and single-valued properties such as `og:title` still replace the site's.
