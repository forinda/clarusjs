---
'clarusjs': patch
---

Effects own what they create (#1299, #839 P3, #885 B8): an `effect()`, `scope()` or `onDispose()` made while an effect runs is undone before its next run and when it stops, so effects nested in an effect no longer pile up, one more on every run. An effect or `onDispose()` started in an event handler now belongs to the handler's island, `@if` branch or `@for` row and ends with it; before, it ran on after the island left the page. After an `await` in a handler there is no owner: keep a `scope()`'s dispose for that work. The browser runtime grows by 58 B gzip.
