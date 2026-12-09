---
'clarusjs': patch
---

A page that isn't a whole document is now put in one with `<html lang="en">` and a `<meta name="viewport" content="width=device-width, initial-scale=1">`. A viewport in the site's `head.tags` replaces that default, and one in the page's `<cl-head>` replaces both; a client route's shell has the site's viewport (or the default), whatever its page sets, as the router keeps the viewport across client navigation. A page in another language renders its own document, or uses a layout that does.
