---
"clarusjs": minor
---

New: `clarusjs check` types ARIA values (bound and written, from a table of WAI-ARIA 1.3's attributes) and `role` tokens, checks `[style.x]` names against CSS properties (or `--custom-property`), and types `{{ }}` in an attribute value as text (an object, or a boolean outside `class` and `aria-*`, is an error). New lint rule `attribute-name` (a warning): an attribute HTML doesn't have on an HTML element, an `aria-*` name ARIA doesn't have, JSX names (`className`, `ariaLabel`, fixable) and `xlink:href` (fixable to `href`). Projects that compiled before may see new check errors where a value was wrong.
