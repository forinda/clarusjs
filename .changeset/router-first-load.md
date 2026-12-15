---
'clarusjs': patch
---

A client route's first render is a page load, not a navigation: focus no longer moves to its heading (with a focus ring), its title isn't announced again, and a `#hash` in the URL is scrolled to (#905).
