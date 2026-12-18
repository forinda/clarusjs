---
'@clarusjs/ui-primitives': minor
'@clarusjs/ui': patch
---

One state attribute for the parts that open and close in JavaScript: `enter()` / `exit()` (and so toasts), the combobox, autocomplete and navigation menu roots write `data-state="open"` or `"closed"`. `data-open` and `data-closed` are still written, as aliases, until the next minor: move selectors on them to `[data-state='open']`. `@clarusjs/ui`'s navigation menu indicator now keys on `data-state`.
