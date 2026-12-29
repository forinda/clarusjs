---
"clarusjs": patch
---

A `<select>` bound with `[(value)]` to a number writes a number (`3`, not `"3"`), as a number field does; a `multiple` select bound to an array of numbers writes numbers (#1909).
