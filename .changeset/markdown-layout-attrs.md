---
"clarusjs": patch
---

A layout with `defAttrs()` no longer puts a Markdown page's `title`, `description` and `path` on its element as attributes: the `<cl-layout>` call `@clarusjs/content` writes is the framework's, as a page's own layout call is (#1965).
