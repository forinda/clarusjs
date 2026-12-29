---
"clarusjs": patch
---

Every status page (`src/pages/403.tscl`, `410.tscl`…, not only 404 and 500) is `noindex` with no canonical or `og:url`, and left out of the sitemap (#1954).
