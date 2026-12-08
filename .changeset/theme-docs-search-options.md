---
"@clarusjs/theme-docs": patch
---

Search results pass axe's `nested-interactive` rule: each result's link is now the `role="option"` itself (with its `id` and `aria-selected`), inside an `<li role="none">`, instead of a link nested in an option. Keyboard use, `aria-activedescendant` and the look are unchanged; a stylesheet that targeted `#search-results [aria-selected="true"] a` should target `#search-results a[aria-selected="true"]`.
