---
"@clarusjs/deploy": patch
---

Vercel: `_redirects` lines work as on Netlify: `*` splats and `:name` placeholders are captured and given to the target, a forced status (`301!`) is read, and a 200 line is a rewrite instead of a redirect (to the page file as Vercel serves it); a line with conditions, or a rewrite to a page the server renders, is left out (#2054).
