---
"@clarusjs/deploy": patch
---

Storage keys that Windows would read as another file name are refused on every system: a trailing space or dot, `CON`, `NUL` and the other device names, a `:` stream, and the characters Windows reserves (#1998). A file stored earlier under a key these rules refuse is still read, listed and deleted.
