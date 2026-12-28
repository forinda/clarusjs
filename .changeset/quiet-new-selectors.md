---
'clarusjs': patch
---

`vite build` no longer warns about standard selectors the CSS minifier doesn't know yet: `::scroll-button()`, `::scroll-marker`, `::scroll-marker-group`, `::column`, `:target-current`, `:target-before` and `:target-after` (their rules were always kept). Any other unknown pseudo-class or pseudo-element, such as a typo, still warns.
