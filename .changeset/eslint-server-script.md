---
"@clarusjs/eslint-plugin": patch
---

Rules run on `<script server>` too, as the docs say they run on each `<script>`: an unused variable or a `let` never reassigned there is reported (#2068).
