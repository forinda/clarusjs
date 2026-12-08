---
'clarusjs': patch
---

Fragment navigation and client routes no longer animate their scroll under `scroll-behavior: smooth` on `<html>`: going to a new page or to a `#hash` on another page jumps at once, as a full page load does. Back and Forward still restore their position smoothly (#905 stays open for them). Links within the page keep the smooth scroll (#905).
