---
'clarusjs': patch
---

A top-level `const` in a component's `<script>` that only an `<icon [map]>` reads no longer makes the component an island. The map is read when the site builds, so a component without state ships no JavaScript, as it does with the map written on the tag (#2134).
