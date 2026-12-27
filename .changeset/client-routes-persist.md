---
'clarusjs': minor
---

Client routes keep `data-cl-persist` elements across navigations, as fragment navigation does: the element on the page moves into the new page in place of the one with the same key, with its state and islands, never leaving the document in browsers with `moveBefore()` (#903).
