---
'clarusjs': patch
---

A layout that is in a page's chain twice (listed twice in the `layouts` option, or there and as a folder layout) now wraps the page once, with a warning; two layouts of a page that both render `<html>` are warned about, naming both (#847).
