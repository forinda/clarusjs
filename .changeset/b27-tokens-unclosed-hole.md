---
'@clarusjs/language-server': patch
---

Semantic tokens no longer stop at a `{{` that isn't closed yet (#880): while a hole is being typed, the rest of the file keeps its colouring, and many unclosed `{{` no longer slow it down.
