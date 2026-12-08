---
'clarusjs': patch
---

Fragment navigation and client routes no longer animate their scroll under `scroll-behavior: smooth` on `<html>`: going to a new page, to a `#hash` on another page, or Back and Forward jump at once, as a full page load does. The page's own `scroll-behavior` is back 300 ms after the navigation ends. Links within the page keep the smooth scroll (#905).
