---
'clarusjs': patch
---

Editor recovery: an unfinished line in a `<script>` (`const a =`, then `const b = 2` on the next line) is the one left out, no longer the complete statement after it.

`clarusjs check` decides whether a component is an island the way the compiler does, so a component whose script only makes ids can read a private context key.
