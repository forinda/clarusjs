---
'@clarusjs/content': minor
---

`markdown({ slugify })` makes heading ids with your own function, and `vitepressSlugify` gives VitePress's ids (punctuation becomes `-`: `HTTPS and HTTP/2` → `#https-and-http-2`), so a site moving from VitePress keeps its anchors. The default ids don't change.
