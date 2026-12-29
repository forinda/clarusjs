---
"@clarusjs/devtools": patch
---

The devtools survive navigations that put a new `<body>` in (a fragment swap without `data-cl-swap`, a client route): the button, panel and picker stay, and the panel keeps hearing page changes (#2057).
