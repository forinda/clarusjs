---
"clarusjs": patch
---

An answer that sets a cookie is never cached for others: its `Cache-Control`, set by `handle()`, a `load()` or an endpoint, becomes `private` (`public` and `s-maxage` dropped, its other directives kept) unless it says `private` or `no-store`, and a CDN's own cache header (`CDN-Cache-Control`, `Surrogate-Control`, `Cloudflare-CDN-Cache-Control`, `Vercel-CDN-Cache-Control`, `Netlify-CDN-Cache-Control`) is removed, since a shared cache would hand the cookie to other visitors (#1947).
