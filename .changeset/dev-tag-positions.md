---
'clarusjs': patch
---

`vite dev`: tags a Vite plugin adds to a page with `head-prepend` or `body-prepend` (the default is `head-prepend`) now go before the page's own head or body content, as Vite places them, instead of at the end.
