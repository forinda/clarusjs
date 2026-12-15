---
'@clarusjs/content': patch
---

A Markdown page passes its layout `title`, `description`, `path` and `headings` in the same spread as `frontmatter`, so a layout that doesn't declare one of them drops it and `clarusjs check` no longer reports it as an unknown prop. A layout that declares them still gets them, typed.
