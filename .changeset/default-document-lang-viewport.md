---
'clarusjs': patch
---

A page that isn't a whole document is now put in one with `<html lang="en">` and a `<meta name="viewport" content="width=device-width, initial-scale=1">` (a viewport in the page's `<cl-head>` replaces it). A page in another language renders its own document, or uses a layout that does.
