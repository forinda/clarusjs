---
'@clarusjs/deploy': patch
---

Netlify: the function's `context` reaches `load()`, guards and endpoints as `platform.context` (`geo`, `site`, `waitUntil()`), so `waitUntil()` from `clarusjs/server` works there (#2162).
