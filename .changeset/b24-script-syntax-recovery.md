---
'clarusjs': patch
---

Editor recovery: a syntax error in a `<script>` while typing (`let x = {` with more script and `</script>` after it) is one error, no longer followed by several "script: Unexpected token" errors and "unclosed <script>". Only the broken statement is left out, so the rest of the script and the template are still checked.
