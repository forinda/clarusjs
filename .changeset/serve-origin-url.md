---
"clarusjs": patch
---

`clarusjs serve` stops at startup, naming it, when its origin (`origin`, `ORIGIN` or `site.url`) isn't an http(s) URL, instead of answering 500 on every server route (#2003).
