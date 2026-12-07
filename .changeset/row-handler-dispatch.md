---
'clarusjs': patch
---

A click in a `@for` row runs that row's handler only. When a handler removed its row, the clicked element was checked against other rows while detached, which browsers answer arbitrarily, so another row's handler could run for the same click (with its own row's values). Dispatch now stops once the element has left the page, and skips handlers whose row was removed during it.
