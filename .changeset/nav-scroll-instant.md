---
'clarusjs': patch
---

Fragment navigation and client routes no longer animate their scroll under `scroll-behavior: smooth` on `<html>`: going to a new page, to a `#hash` on another page, or Back and Forward jump at once, as a full page load does. The page's own `scroll-behavior` (an inline `style` on `<html>` included) is back 300 ms after the navigation ends; a navigation cancelled before it changed the URL leaves it alone. Links within the page keep the smooth scroll (#905).

On a client route, the scroll stays instant after the next page's `<html>` attributes are put in, and the `scroll-behavior` put back is that page's own, not the one before's.
