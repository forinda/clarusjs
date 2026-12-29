---
"clarusjs": patch
---

A nested island's `from()` (`clarusjs/interop`) subscribes once, when the island attaches: no longer again each time its parent island renders its HTML in the browser (an `@for` row, an `@if` branch, new props), which doubled the subscriptions of a list of islands (#1897).
