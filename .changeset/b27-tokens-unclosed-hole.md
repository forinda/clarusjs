---
'@clarusjs/language-server': patch
---

Semantic tokens no longer stop at a `{{` that isn't closed yet (#880): while a hole is being typed, the rest of the file keeps its colouring (a later `<script>` or `<style>` body stays code, an `@import` stays a directive), and many unclosed `{{` no longer slow it down.
