---
"@clarusjs/language-server": patch
---

`[x]` completions are named for what they set: an attribute binding (saying what `true`, `false` and `null` do) unless the compiler sets a DOM property (`[selected]` on `<option>`, `[muted]`, `[indeterminate]`, `[srcObject]`, a custom element's object or function). Static `role` and `aria-*` values complete from ARIA 1.3, including the roles the HTML data lacks.
