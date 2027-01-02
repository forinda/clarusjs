---
"clarusjs": patch
---

The `accessible-name` lint rule follows accname 1.2 more closely: an empty `aria-label` or `title`, hidden content (`aria-hidden="true"`, `hidden`) and spaces (`&nbsp;`) no longer count as a name; `<input type="button">` without a value and `<input type="image">` without an alt are reported; a custom element inside a button (a library's icon) is given the benefit of the doubt, as a component is (#2216).
