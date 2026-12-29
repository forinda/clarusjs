---
'@clarusjs/content': patch
---

A `<style>` or `<script>` written in a Markdown page keeps its text (#2047): `@media` and other at-rules, and an `@` in a script's strings, are no longer written `&#64;` (browsers decode no entities there). A style's `{{` is written `{\{`, the same in CSS; a script runs as written where it stands (an inline script), and JSON-LD stays static JSON, as in the frontmatter's `head`.
