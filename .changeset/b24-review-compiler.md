---
'clarusjs': patch
---

Editor recovery: a syntax error that starts a new statement in a `<script>` (`const a = 1;` then a stray `@` line) leaves out only its own line, no longer the finished statement before it, so `a` stays declared.
