---
'clarusjs': patch
---

A `headers` rule for a page's exact path, such as `/admin`, now also covers the page's `<path>.html` copy (`/admin.html`) in the `_headers` file the build writes. Static hosts serve that copy as it is. The same goes for the rules in `public/_headers`, and for a page whose own path ends in `.html`. Rules that end in `*` or in a placeholder already covered the copies.
