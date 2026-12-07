---
'clarusjs': patch
---

A reactive `{{ }}` inside `<title>`, `<textarea>` or `<style>` in an interactive component says what to write instead (#778): compute a title in `load()` and pass it as an input, or move `<title>` to a component without a `<script>`; bind a textarea's `[value]`; set a CSS custom property from the template.
