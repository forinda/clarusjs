---
"clarusjs": patch
---

`clarusjs check` and `vite build` warn on an endpoint a page answers for, which is never reached: one on the same path as a page, or one a page's `[param]` or catch-all takes (#1924).
