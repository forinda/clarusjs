---
'clarusjs': patch
---

The errors for a reactive `<title>` and for JSON-LD in an island say to move it to a component with neither a `<script>` nor an `@model`: an `@model` makes a component an island too, script or not.
