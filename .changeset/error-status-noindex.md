---
"clarusjs": patch
---

A page answering with an error status (`status(404)` in its `load()`) is `noindex` with no canonical or `og:url`, as the 404 and 500 pages are. The docs say that `redirect()` sends its target as written, so a path under a base needs the base (#1942).
