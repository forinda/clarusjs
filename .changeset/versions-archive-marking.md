---
'@clarusjs/theme-docs': patch
---

Archived pages built by another generator (VitePress) are marked cleanly: their own `<meta name="robots">` is replaced by `noindex` instead of a second one being added, a canonical link to `x.html` or `x/index.html` points at the latest docs' clean URL, and the banner's link has `target="_self"` so a client-side router (VitePress's) doesn't take the click over (#1500).
