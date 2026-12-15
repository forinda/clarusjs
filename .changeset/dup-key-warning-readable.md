---
'clarusjs': patch
---

The development warning for a repeated `@for` key prints an object key readably (as JSON, falling back to `String()` for a cyclic one) instead of `[object Object]` (#842). Production builds are unchanged.
