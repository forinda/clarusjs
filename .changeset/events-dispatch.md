---
"clarusjs": patch
---

Event handlers are found through the element an event passes, not by checking every `@for` row's handlers: a click on the last of 5,000 rows took about 467 ms in Chromium, and now costs the same as on the first. Handlers run along the path the event took when it started, so a handler that removes its own element (a row's delete button, an `@if` branch's close button) no longer stops the handlers further out. A handler that throws is reported with `reportError()` and the handlers further out still run (#832).
