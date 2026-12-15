---
'clarusjs': patch
---

Editor recovery: an unfinished line in a `<script>` (`const a =`, then `const b = 2` on the next line) is the one left out, no longer the complete statement after it.
