---
'clarusjs': patch
---

A `state()` is one object instead of two: 10,000 `@for` rows hold 355 KB less memory (Chromium), and the browser runtime is 2 B smaller.
