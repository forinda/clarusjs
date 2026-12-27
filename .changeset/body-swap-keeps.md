---
'clarusjs': minor
---

Fragment navigation without a `data-cl-swap` region: each top-level part of the body that the new page has exactly as it is stays the same element, so its scroll position, focus and island state survive the navigation, as with `data-cl-persist` (#903).
