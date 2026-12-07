---
'clarusjs': patch
---

`cookies.set()` throws when a `path` or `domain` holds a character a cookie attribute can't (`;`, `,`, whitespace, control characters).
