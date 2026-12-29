---
"clarusjs": patch
---

The build's link check reads the markup only: an `<a href>` inside a `<script>` or `<style>` body is skipped, a `name` is an anchor only on `<a>` (not `<meta name="description">`), and ids are read with their entities decoded, so `#q&a` finds `id="q&amp;a"` (#1976).
