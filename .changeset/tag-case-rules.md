---
'clarusjs': patch
---

Elements the compiler has rules for (`script`, `style`, `iframe`, `link`, `meta`, form fields and others) must be written in lowercase. HTML tag names are case-insensitive, so `<SCRIPT>` is a `<script>` to the browser and gets the same rules; the compiler now says so instead of treating it as another element.
