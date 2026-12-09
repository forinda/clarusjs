---
"@clarusjs/editor": patch
---

`plainText()` takes every format a field posts: `'text'` (from the bare textarea) comes back as typed, with `\n` line endings, and an unknown format gives `''`. The `Format` type is now exported from `@clarusjs/editor/plain-text` and `@clarusjs/editor` too.
