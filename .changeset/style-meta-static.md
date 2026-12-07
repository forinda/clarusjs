---
'clarusjs': patch
---

A `{{ }}` hole is now refused in any `<style>` (a layout's `<head>`, an `<svg>`, a branch), as it already was in a component's own: set a CSS custom property from the template instead. The `content` of a `<meta http-equiv>` must be static, like other attributes that change what the page loads or where it goes.
