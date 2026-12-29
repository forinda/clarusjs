---
"clarusjs": patch
---

`<pre>{{ v }}</pre>` (and `<listing>`) keeps a line break `v` starts with: the compiler writes one after the tag, which the HTML parser drops, as for `<textarea>` (#1912).
