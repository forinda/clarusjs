---
"clarusjs": patch
---

`clarusjs serve` answers a POST (or another method but GET and HEAD) to a static file with 405 and `Allow: GET, HEAD`, not 404 (#2009).
