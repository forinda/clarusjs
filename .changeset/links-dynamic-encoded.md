---
"clarusjs": patch
---

The build's link check accepts a link to a dynamic page whose param has a space or a letter beyond ASCII (an `entries()` value such as `café`), instead of failing the build with a broken link (#2013).
