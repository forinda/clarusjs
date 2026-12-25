---
'clarusjs': patch
---

A page's own `POST` (in its `.load.ts`) gets its handler's `bodyLimit`, or its module's `config.bodyLimit`, as an endpoint does: `clarusjs serve`, `vite preview` and the dev server no longer answer `413` at the site's limit, so a form can post a large file to its own page (#1818).
