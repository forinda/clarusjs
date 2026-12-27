---
"@clarusjs/prettier-plugin": patch
---

A template node of a type the plugin doesn't know, from a newer clarusjs minor, is kept as written, and the rest of the file is still formatted. One without children no longer stops the formatter (#1043).
