---
"clarusjs": patch
---

Fragment navigation: a link to a page with no fragment to swap in (a file such as `/robots.txt`, a missing page, a client route, a guard's redirect, a page from another deploy) loads that page normally without firing `navigateerror`, so `onNavigateError()` no longer reports it as a failed navigation (#904). Real failures (a network error, a page that throws) are still reported.
