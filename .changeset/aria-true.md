---
"clarusjs": patch
---

`true` on any `aria-*` attribute now writes `"true"`, on the server and in the browser (bound, spread or passed to a component's root). It wrote an empty value before, which ARIA reads as not set: `[aria-hidden]="!open"` didn't hide, and `[aria-invalid]="invalid"` didn't mark the field. `false` still removes the attribute, except on `aria-expanded`, `aria-pressed`, `aria-checked` and `aria-selected`, which keep `"false"`.
