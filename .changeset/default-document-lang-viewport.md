---
'clarusjs': patch
---

A page that isn't a whole document is now put in one with `<html lang="en">` and a `<meta name="viewport" content="width=device-width, initial-scale=1">`. A viewport in the site's `head.tags` replaces that default, and one in the page's `<cl-head>` replaces both; a client route's shell has the site's viewport (or the default) and then its page's own, and the router puts in each page's own viewport, or the site's, as it navigates between client routes. A page in another language renders its own document, or uses a layout that does.
