---
'clarusjs': patch
---

The server warns, once per route, when a rendered page has content before its `<html>` (a layout wrapping a full-document layout, such as a config layout around a folder's `+layout.tscl`): the browser moves that content and the head's stylesheets into `<body>`, so the page paints unstyled. The warning names the route and links to the layouts guide (#1125).
