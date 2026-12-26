---
'@clarusjs/deploy': minor
---

Vercel: a page's trailing-slash form is now a 308 to the form without it, instead of a second 200, so search engines see one URL per page. The 308 keeps a write's method and body. The base's root keeps its slash. Each page's `<path>.html` copy, which clarusjs now writes for other static hosts, is left out of the upload, so a page is never answered at a second URL that its header rules miss. A `public/<path>.html` of your own beside a page is still uploaded.
