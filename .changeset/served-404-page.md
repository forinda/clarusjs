---
'clarusjs': patch
---

`clarusjs serve` and `vite preview` answer unknown paths with the site's 404 page when that page is rendered per request (every route `'server'`, so there is no `404.html`), instead of a plain "Not Found" (#1821).
