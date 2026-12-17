---
'clarusjs': minor
---

New `site.lang` option (#1070): the language of a page that has no `<html>` of its own (no document layout), and of a client route's shell, as its `<html lang>`. It defaults to `en`, as before. A page or layout that writes `<html lang>` keeps its own.
