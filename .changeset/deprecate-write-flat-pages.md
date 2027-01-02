---
"clarusjs": minor
"@clarusjs/deploy": patch
---

`ctx.writeFlatPages()` is deprecated (removed in 2.0), and a call warns once per plugin: since 0.42 every build writes each page's `<path>.html` itself, so it did nothing, silently. The Netlify and Cloudflare adapters no longer call it (#2227).
