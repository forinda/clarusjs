---
"clarusjs": patch
---

`_headers` cache rules (`Cache-Control`, `CDN-Cache-Control` and its host-named forms, `Surrogate-Control`) are no longer added to an answer that sets a cookie or says `private` or `no-store`, in `clarusjs serve`, `vite preview` and the Netlify and Cloudflare functions (#1995).
