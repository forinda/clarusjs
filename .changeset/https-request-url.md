---
"clarusjs": patch
---

A request that came over TLS (Vite's `server.https`, a Node HTTPS server) has an `https:` URL, so `request.url` is right and a same-origin POST isn't refused as cross-site (#2012).
