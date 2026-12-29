---
'@clarusjs/content': patch
---

A page with CRLF line endings expands its `<<<` snippets and `<!-- @include: -->`s, and a CRLF snippet file has its `#region`s found, as with LF line endings (#2049); a snippet's lines come without the `\r`.
