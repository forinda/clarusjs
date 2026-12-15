---
'@clarusjs/theme-docs': patch
---

`<meta charset="utf-8">` is now the first element in a theme page's `<head>`, before the inline theme script, so the browser reads the encoding within the first 1024 bytes (#852).
