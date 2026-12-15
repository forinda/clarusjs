---
'clarusjs': patch
---

`useId()` on the server prefixes each page's ids with a hash of its URL (`cl-1x2y3z-0`), so two pages never share an id: after a fragment swap, an element kept from the previous page (`data-cl-persist`, or anything outside the swapped region) no longer carries the same id as one on the new page. The page and its fragment still render the same ids.
