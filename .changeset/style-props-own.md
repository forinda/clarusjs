---
"clarusjs": patch
---

`[style.x]` bindings in an island (alone or with a written `style="…"`) now set and remove only their own properties
through CSSOM, instead of rewriting the whole `style`: a property set by a `[use]` behaviour or a library survives
their updates (#831). A bound `[style]` (an object or a string) still writes the whole style.
