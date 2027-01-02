---
"clarusjs": patch
---

`renderDocument()` adds `<meta charset="utf-8">` to the head it makes for a view that is its own `<html>` with no `<head>`, as it does for a wrapped view, so a mail client doesn't guess the encoding of non-ASCII text (#2236).
