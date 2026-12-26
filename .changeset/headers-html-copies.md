---
'clarusjs': patch
---

A `headers` rule for a page's exact path, such as `/admin`, now also covers the page's `<path>.html` copy (`/admin.html`) in the `_headers` file the build writes. Static hosts serve that copy as it is. Rules that end in `*` or in a placeholder already covered the copies.
