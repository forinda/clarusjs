---
'clarusjs': patch
---

A page change (fragment navigation or a client route) starts loading the next page's islands as soon as its HTML arrives, while its stylesheets load and `beforeSwap` hooks run, instead of once the page is in: they attach sooner after the swap. The swap never waits for them, a failed load is reported by the loader as before, and each chunk is still fetched once. Only islands that attach right away (no `attach` mode) and only from the page's own origin.
