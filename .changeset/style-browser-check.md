---
"clarusjs": patch
---

Style bindings rendered in the browser are checked as on the server: a `[style]` or `[style.x]` value in an `@if` branch or a `@for` row an island renders leaves out what server-rendered HTML leaves out, so data can't add declarations there (#1889).
